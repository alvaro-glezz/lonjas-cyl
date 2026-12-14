"""El post diario de la campaña de diciembre: un carrusel de 2 a 7 imágenes (1080×1350) con un diseño distinto cada día.

Seis diseños («editorial», «bloques», «suave», «periodico», «oscuro», «kraft»), cada uno con su paleta, tipografía y
composición. Las diapositivas se describen con datos (portada, tabla, podio, rejilla, tarjeta, cierre) y se dibujan como
HTML en Chromium sin pantalla. Todas las cifras salen de data/*.json; nada se inventa.

  python scraper/posts.py [diseño] [carpeta]      crea un carrusel de muestra con los datos de hoy
"""
from __future__ import annotations

import html
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import redes  # noqa: E402
from instagram import DIAS, balance, corto, nombre_corto, principales  # noqa: E402
from paginas import WEB, num  # noqa: E402

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
FUENTES = {"Barlow Condensed": [(700, RAIZ / "fonts" / "barlow-condensed-latin-700-normal.woff2"), (600, RAIZ / "fonts" / "barlow-condensed-latin-600-normal.woff2")],
           "Public Sans": [(400, RAIZ / "fonts" / "public-sans-latin-400-normal.woff2"), (600, RAIZ / "fonts" / "public-sans-latin-600-normal.woff2"),
                           (700, RAIZ / "fonts" / "public-sans-latin-700-normal.woff2")],
           "Caveat": [(700, AQUI / "dos" / "fuentes" / "caveat-latin-700-normal.woff2")]}
DISENOS = ["editorial", "bloques", "suave", "periodico", "oscuro", "kraft"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

# fondo, tinta, acento, acento2, tarjeta, tinta de tarjeta, sube, baja, letra de títulos
PALETAS = {
    "editorial": dict(fondo="#f4efe4", tinta="#1d2a22", ac="#24503c", ac2="#b9861f", tarj="#ffffff", ttarj="#1d2a22", sube="#23774a", baja="#b3402a"),
    "bloques":   dict(fondo="#ffd23f", tinta="#111111", ac="#111111", ac2="#ee4266", tarj="#ffffff", ttarj="#111111", sube="#0b8a4a", baja="#d7263d"),
    "suave":     dict(fondo="#e8f1ee", tinta="#21403a", ac="#3a8f7a", ac2="#f29e4c", tarj="#ffffff", ttarj="#21403a", sube="#2e8b57", baja="#d05a43"),
    "periodico": dict(fondo="#f7f4ec", tinta="#151515", ac="#151515", ac2="#a3271f", tarj="#f7f4ec", ttarj="#151515", sube="#1e6b3c", baja="#a3271f"),
    "oscuro":    dict(fondo="#101814", tinta="#eef4ef", ac="#7de2a6", ac2="#ffd166", tarj="#1b2620", ttarj="#eef4ef", sube="#7de2a6", baja="#ff8a73"),
    "kraft":     dict(fondo="#cdb08a", tinta="#2a2117", ac="#2f5d46", ac2="#9e2f20", tarj="#fbf4e4", ttarj="#2a2117", sube="#245f3a", baja="#9e2f20"),
}


def esc(t) -> str:
    return html.escape(str(t if t is not None else ""))


def _css(diseno: str) -> str:
    p = PALETAS[diseno]
    caras = "".join(f'@font-face{{font-family:"{f}";font-weight:{w};src:url("{ruta.as_uri()}") format("woff2")}}'
                    for f, lista in FUENTES.items() for w, ruta in lista)
    base = f"""{caras}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{width:1080px;height:1350px;overflow:hidden}}
body{{background:{p['fondo']};color:{p['tinta']};font-family:"Public Sans";position:relative}}
.marca{{position:absolute;top:56px;left:72px;font:700 40px "Barlow Condensed";letter-spacing:.04em;color:{p['ac']}}}
.fecha{{position:absolute;top:60px;right:72px;font:600 30px "Public Sans";opacity:.75}}
.pie{{position:absolute;bottom:48px;left:72px;right:72px;display:flex;justify-content:space-between;font:600 26px "Public Sans";opacity:.7}}
.cont{{position:absolute;top:150px;left:72px;right:72px;bottom:120px;display:flex;flex-direction:column}}
h1{{font:700 118px/0.98 "Barlow Condensed";letter-spacing:-.01em}}
h2{{font:700 76px/1 "Barlow Condensed";margin-bottom:14px}}
.sub{{font:600 34px/1.3 "Public Sans";opacity:.8;margin-top:18px}}
.mano{{font-family:"Caveat";font-weight:700}}
table{{width:100%;border-collapse:collapse;margin-top:26px;font-size:36px}}
td{{padding:19px 8px;border-bottom:2px solid {p['tinta']}22}}
td.v{{text-align:right;font:700 50px "Barlow Condensed";white-space:nowrap}}
td.c{{text-align:right;font:700 30px "Public Sans";width:200px;white-space:nowrap}}
.s{{color:{p['sube']}}} .b{{color:{p['baja']}}} .r{{opacity:.6}}
.rej{{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:30px}}
.celda{{background:{p['tarj']};color:{p['ttarj']};border-radius:28px;padding:26px 28px;min-height:210px}}
.celda .n{{font:700 40px "Barlow Condensed"}} .celda .v{{font:700 84px/1 "Barlow Condensed";margin-top:6px}}
.celda .d{{font:600 26px "Public Sans";opacity:.75;margin-top:6px}}
.podio{{display:flex;align-items:flex-end;gap:22px;margin-top:auto;height:760px}}
.pd{{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}}
.pd .bl{{width:100%;border-radius:22px 22px 0 0;background:{p['ac']};color:{p['fondo']};display:flex;align-items:flex-start;justify-content:center;font:700 120px "Barlow Condensed";padding-top:14px}}
.pd .bl.o{{background:{p['ac2']}}}
.pd .vv{{font:700 74px "Barlow Condensed"}} .pd .nn{{font:700 36px "Public Sans";margin-bottom:10px;text-align:center}}
.tarjeta{{background:{p['tarj']};color:{p['ttarj']};border-radius:36px;padding:60px 56px;margin-top:auto;margin-bottom:auto}}
.tarjeta .num{{font:700 140px/1 "Barlow Condensed";color:{p['ac2']}}}
.tarjeta h3{{font:700 74px/1.02 "Barlow Condensed";margin:12px 0 20px}}
.tarjeta p{{font:600 42px/1.35 "Public Sans"}}
.grande{{font:700 330px/0.9 "Barlow Condensed";color:{p['ac2']};margin-top:60px}}
.portada .cont{{justify-content:center}} .portada h1{{font-size:150px}} .portada .sub{{font-size:40px}}
table.larga td{{padding-top:13px;padding-bottom:13px}}
.chip{{display:inline-block;background:{p['ac']};color:{p['fondo']};font:700 30px "Public Sans";padding:10px 22px;border-radius:40px;margin:22px 10px 0 0}}
.lista{{margin-top:34px;font:600 40px/1.6 "Public Sans"}}
"""
    extra = {
        "editorial": f"""h1{{border-left:18px solid {p['ac2']};padding-left:28px}} .portada h1{{font-size:150px}}
            .portada .banda{{position:absolute;left:0;right:0;bottom:0;height:300px;background:{p['ac']};z-index:-1}}
            .portada .pie{{color:{p['fondo']};opacity:.9}}""",
        "bloques": f"""h1{{background:#111;color:{p['fondo']};padding:18px 26px;display:inline-block;align-self:flex-start;transform:rotate(-1.5deg)}}
            .celda,.tarjeta,table{{border:6px solid #111;box-shadow:14px 14px 0 #111}} table{{background:#fff}} td{{border-bottom:4px solid #111}}""",
        "suave": f""".cont{{top:170px}} h1{{color:{p['ac']}}} .celda,.tarjeta{{box-shadow:0 18px 50px rgba(30,70,60,.12)}}
            table{{background:#fff;border-radius:30px;overflow:hidden}} td{{padding-left:26px;padding-right:26px}}""",
        "periodico": f"""body{{background-image:linear-gradient(#0000 0 0)}} .marca{{left:0;right:0;text-align:center;font-size:56px;top:40px;letter-spacing:.2em}}
            .fecha{{left:72px;right:72px;top:112px;text-align:center;border-top:3px solid #151515;border-bottom:1px solid #151515;padding:8px 0;font-size:24px}}
            .cont{{top:200px}} h1{{text-transform:uppercase;font-size:104px;text-align:center}} h2{{text-transform:uppercase}}
            .sub{{text-align:center;font-style:italic}} .tarjeta{{border-top:6px double #151515;border-bottom:6px double #151515;border-radius:0}}""",
        "oscuro": f"""h1{{color:{p['ac']};text-shadow:0 0 40px {p['ac']}55}} .celda,.tarjeta{{border:2px solid {p['ac']}55}}
            body{{background:radial-gradient(circle at 80% 10%,#1f3a2c,#101814 60%)}}""",
        "kraft": f"""h1{{font-family:"Caveat";font-size:130px;line-height:.95}} h2{{font-family:"Caveat";font-size:88px}}
            .celda,.tarjeta,table{{transform:rotate(-.8deg)}} table{{background:{p['tarj']};padding:10px}}
            body{{background-image:radial-gradient(#0000001a 1px,transparent 1.5px);background-size:9px 9px}}""",
    }[diseno]
    return base + extra


def _pagina(diseno: str, cuerpo: str, fecha: str, n: int, total: int, clase: str = "") -> str:
    return (f'<!doctype html><html lang="es"><head><meta charset="utf-8"><style>{_css(diseno)}</style></head>'
            f'<body class="{clase}"><div class="marca">LONJAS CyL</div><div class="fecha">{esc(fecha)}</div>{cuerpo}'
            f'<div class="pie"><span>{esc(WEB.replace("https://", "").rstrip("/"))}</span><span>{n}/{total} →</span></div></body></html>')


def _cambio_html(p: dict) -> str:
    a, b = p.get("ant"), p.get("act")
    if a is None or b is None:
        return '<span class="r">—</span>'
    d = b - a
    if abs(d) < 1e-9:
        return '<span class="r">= repite</span>'
    return f'<span class="{"s" if d > 0 else "b"}">{"▲" if d > 0 else "▼"} {redes.signo(d, 2 if abs(d) < 1 else 0)}</span>'


def diapositiva(d: dict, diseno: str, fecha: str, n: int, total: int) -> str:
    c = d["clase"]
    if c == "portada":
        chips = "".join(f'<span class="chip">{esc(x)}</span>' for x in d.get("chips", []))
        grande = f'<div class="grande">{esc(d["grande"])}</div><div class="sub">{esc(d.get("grande_pie", ""))}</div>' if d.get("grande") else ""
        cuerpo = f'<div class="cont"><h1>{esc(d["titulo"])}</h1><div class="sub">{esc(d.get("sub", ""))}</div>{grande}<div>{chips}</div></div><div class="banda"></div>'
        return _pagina(diseno, cuerpo, fecha, n, total, "portada")
    if c == "tabla":
        filas = "".join(f'<tr><td>{esc(f["nombre"])}</td><td class="v">{esc(f["valor"])}</td><td class="c">{f.get("cambio_html", "")}</td></tr>' for f in d["filas"])
        cuerpo = f'<div class="cont"><h2>{esc(d["titulo"])}</h2><div class="sub">{esc(d.get("sub", ""))}</div><table class="{"larga" if len(d["filas"]) > 7 else ""}">{filas}</table>' \
                 f'<div class="sub" style="margin-top:auto">{esc(d.get("nota", ""))}</div></div>'
        return _pagina(diseno, cuerpo, fecha, n, total)
    if c == "podio":
        orden = [1, 0, 2] if len(d["items"]) >= 3 else list(range(len(d["items"])))
        alturas = {0: 520, 1: 380, 2: 280}
        cols = "".join(f'<div class="pd"><div class="nn">{esc(d["items"][k]["etiqueta"])}</div><div class="vv">{esc(d["items"][k]["texto"])}</div>'
                       f'<div class="bl{" o" if k == 0 else ""}" style="height:{alturas.get(k, 240)}px">{k + 1}</div></div>' for k in orden)
        cuerpo = f'<div class="cont"><h2>{esc(d["titulo"])}</h2><div class="sub">{esc(d.get("sub", ""))}</div><div class="podio">{cols}</div></div>'
        return _pagina(diseno, cuerpo, fecha, n, total)
    if c == "rejilla":
        celdas = "".join(f'<div class="celda"><div class="n">{esc(x["nombre"])}</div><div class="v">{esc(x["valor"])}</div><div class="d">{esc(x["detalle"])}</div></div>'
                         for x in d["celdas"][:6])
        cuerpo = f'<div class="cont"><h2>{esc(d["titulo"])}</h2><div class="sub">{esc(d.get("sub", ""))}</div><div class="rej">{celdas}</div></div>'
        return _pagina(diseno, cuerpo, fecha, n, total)
    if c == "tarjeta":
        cuerpo = f'<div class="cont"><div class="tarjeta"><div class="num">{esc(d.get("numero", ""))}</div><h3>{esc(d["titulo"])}</h3><p>{esc(d["texto"])}</p></div></div>'
        return _pagina(diseno, cuerpo, fecha, n, total)
    if c == "cierre":
        cuerpo = ('<div class="cont" style="justify-content:center"><h1>Todos los precios, gratis</h1>'
                  '<div class="lista">✔ Todas las lonjas de Castilla y León<br>✔ Comparador y avisos por Telegram<br>✔ Gasóleo B, Europa y mundo, plazos</div>'
                  f'<div class="sub">Enlace en la bio · {esc(WEB.replace("https://", "").rstrip("/"))}</div>'
                  '<div class="sub">Guarda este post y compártelo con quien lo necesite.</div></div>')
        return _pagina(diseno, cuerpo, fecha, n, total)
    raise ValueError(f"Diapositiva desconocida: {c}")


# ---------- contenidos ----------

def fecha_larga(hoy: date) -> str:
    return f"{DIAS[hoy.weekday()]} {hoy.day} de {MESES[hoy.month - 1]}".capitalize()


def de_sesiones(lonjas: list[dict], hoy: date) -> tuple[list[dict], list[str]]:
    """«Hoy en las lonjas»: portada + una tabla por cada sesión nueva."""
    moves = [(abs((p["act"] - p["ant"]) / p["ant"]) if p.get("ant") else 0, l, p) for l in lonjas for p in principales(l) if p.get("act") is not None]
    _, lm, pm = max(moves, key=lambda x: x[0]) if moves else (0, None, None)
    nombres = [nombre_corto(l) for l in lonjas]
    portada = {"clase": "portada", "titulo": "Hoy en las lonjas" if len(lonjas) > 1 else f"Lonja de {nombres[0]}",
               "sub": "Sesión nueva: " + ", ".join(nombres) if len(lonjas) > 1 else f"Sesión del {DIAS[date.fromisoformat(lonjas[0]['fecha']).weekday()]} {corto(lonjas[0]['fecha'])}",
               "chips": nombres[:4]}
    if pm and pm.get("ant") and pm["act"] != pm["ant"]:
        portada.update(grande=f"{redes.signo(pm['act'] - pm['ant'], 2 if abs(pm['act'] - pm['ant']) < 1 else 0)} {pm['unidad'].replace(' vivo', '').replace(' canal', '')}",
                       grande_pie=f"{pm['producto']} en {nombre_corto(lm)}: el mayor cambio de la sesión")
    slides, lineas = [portada], []
    for l in lonjas[:5]:
        filas = [{"nombre": p["producto"][:26], "valor": f"{num(p['act'])} {p['unidad']}", "cambio_html": _cambio_html(p)} for p in principales(l, 8)]
        s, b, i = balance(l)
        slides.append({"clase": "tabla", "titulo": l.get("nombre", l["id"]), "sub": f"Sesión del {corto(l['fecha'])}", "filas": filas,
                       "nota": f"▲ {s} suben · ▼ {b} bajan · = {i} repiten"})
        lineas += [f"📊 {l.get('nombre', l['id'])} ({corto(l['fecha'])}):"] + [
            f"• {p['producto']}: {num(p['act'])} {p['unidad']}" + (f" ({redes.signo(p['act'] - p['ant'], 2 if abs(p['act'] - p['ant']) < 1 else 0)})" if p.get('ant') not in (None, p['act']) else "")
            for p in principales(l, 6)] + [""]
    return slides, lineas


def de_tema(tema: str, datos: dict, hoy: date) -> tuple[list[dict], list[str]] | None:
    import temas
    clase, _, arg = tema.partition(":")
    if clase == "ranking":
        x = temas.ranking_items(datos, hoy, arg)
        if not x:
            return None
        r = x["r"]
        top = x["items"]
        slides = [{"clase": "portada", "titulo": f"{temas.n_(arg)}: ¿quién paga más?", "sub": x["sub"], "grande": top[0]["texto"],
                   "grande_pie": f"{r['unidad']} en {top[0]['etiqueta']}, la que más paga"}]
        if len(top) >= 3:
            slides.append({"clase": "podio", "titulo": "El podio", "sub": x["sub"], "items": top[:3]})
        slides.append({"clase": "tabla", "titulo": "Todas las lonjas", "sub": x["sub"],
                       "filas": [{"nombre": f"{l.get('nombre', l['id'])}", "valor": f"{num(p['act'])}", "cambio_html": _cambio_html(p)} for l, p in r["filas"][:8]],
                       "nota": x["nota"]})
        return slides, x["lineas"]
    if clase == "semana":
        import reels30
        filas, lineas = [], []
        for k in reels30.RESUMEN:
            x = temas.ranking_items(datos, hoy, k)
            if x:
                l, p = x["r"]["filas"][0]
                filas.append({"nombre": temas.n_(k), "valor": f"{num(p['act'])} {x['r']['unidad']}", "detalle": f"{nombre_corto(l)} · {temas.cambio(p)}"})
                lineas.append(f"• {temas.n_(k)}: {num(p['act'])} {x['r']['unidad']} en {nombre_corto(l)} ({temas.cambio(p)})")
        if len(filas) < 4:
            return None
        return [{"clase": "portada", "titulo": "Los mejores precios de la semana", "sub": "La lonja que más paga por cada producto", "chips": [f["nombre"] for f in filas[:4]]},
                {"clase": "rejilla", "titulo": "Quién paga más", "sub": "Últimas sesiones de cada lonja", "celdas": filas[:6]}], lineas
    if clase == "europa":
        e = temas.europa(hoy, arg)
        if not e:
            return None
        sc = e[0][0]
        return [{"clase": "portada", "titulo": sc["titulo"], "sub": sc["sub"], "grande": next((i["texto"] for i in sc["items"] if i.get("destacar")), sc["items"][0]["texto"]),
                 "grande_pie": "€/t en España · " + sc.get("nota", "")},
                {"clase": "tabla", "titulo": "Precio medio por país", "sub": sc["sub"],
                 "filas": [{"nombre": i["etiqueta"], "valor": f"{i['texto']} €/t", "cambio_html": "★" if i.get("destacar") else ""} for i in sc["items"]],
                 "nota": "Fuente: Comisión Europea"}], e[1]
    if clase == "consejo":
        e = temas.consejo(arg)
        sc = e[0][0]
        return [{"clase": "portada", "titulo": sc["titulo"], "sub": "Guárdalo para tenerlo a mano"}] + \
            [{"clase": "tarjeta", "numero": f"{i + 1}", "titulo": it["titulo"], "texto": it["texto"]} for i, it in enumerate(sc["items"])], e[1]
    if clase == "gasoleo":
        e = temas.gasoleo("barras")
        if not e:
            return None
        sc = e[0][0]
        return [{"clase": "portada", "titulo": "Gasóleo B por provincia", "sub": sc["sub"], "grande": sc["items"][0]["texto"], "grande_pie": f"en {sc['items'][0]['etiqueta']}, la más barata"},
                {"clase": "tabla", "titulo": "Media por provincia", "sub": sc["sub"], "filas": [{"nombre": i["etiqueta"], "valor": i["texto"], "cambio_html": ""} for i in sc["items"][:9]],
                 "nota": sc.get("nota", "")}], e[1]
    return None


def contenido(plan: dict, datos: dict, estado: dict, hoy: date, solo_sesiones: bool = False) -> dict | None:
    """El post de hoy: si hay sesiones nuevas, «Hoy en las lonjas»; si no, el tema del plan (y otros de reserva)."""
    import instagram as ig
    pend = [x for x in ig.pendientes(datos, estado, hoy) if x["tipo"] == "sesion"]
    lonjas = {l["id"]: l for l in datos.get("lonjas", [])}
    if pend:
        ls = [lonjas[x["lonja"]] for x in pend]
        slides, lineas = de_sesiones(ls, hoy)
        tema, marcar = "sesiones", {l["id"]: l["fecha"] for l in ls}
        cab = "📊 " + ("Hoy en las lonjas de Castilla y León" if len(ls) > 1 else f"{ls[0].get('nombre')}: sesión nueva")
    elif solo_sesiones:
        return None
    else:
        marcar = {}
        for tema in [plan["post_tema"], *plan.get("post_reserva", []), "semana", "consejo:leer"]:
            c = de_tema(tema, datos, hoy)
            if c:
                slides, lineas = c
                break
        else:
            return None
        cab = "📌 " + slides[0]["titulo"]
    slides.append({"clase": "cierre"})
    base = f"{hoy}-post-{tema.replace(':', '-')}"
    imagenes = [f"{base}-{i + 1}.jpg" for i in range(len(slides))]
    from instagram import etiquetas, pie_texto
    texto = "\n".join([cab, "", *lineas, pie_texto(WEB), "Precios orientativos: confírmalos con tu lonja o comprador.", "",
                       etiquetas("#lonjas", "#agricultura", "#castillayleon")])[:2150]
    return {"tipo": "post", "id": base, "texto": texto, "imagenes": imagenes, "diseno": plan["diseno"], "slides": slides,
            "fecha_txt": fecha_larga(hoy), "lineas": lineas, **({"lonjas": marcar} if marcar else {})}


def render(item: dict, carpeta: Path) -> list[Path]:
    from playwright.sync_api import sync_playwright
    carpeta.mkdir(parents=True, exist_ok=True)
    out = []
    total = len(item["slides"])
    with sync_playwright() as p:
        nav = p.chromium.launch(args=["--allow-file-access-from-files"])
        pag = nav.new_page(viewport={"width": 1080, "height": 1350})
        for i, (d, nombre) in enumerate(zip(item["slides"], item["imagenes"])):
            pagina = carpeta / f".diapositiva-{i}.html"           # desde un archivo: así carga las fuentes locales
            pagina.write_text(diapositiva(d, item["diseno"], item["fecha_txt"], i + 1, total), encoding="utf-8")
            pag.goto(pagina.as_uri(), wait_until="load")
            pag.evaluate("document.fonts.ready")
            pagina.unlink()
            destino = carpeta / nombre
            pag.screenshot(path=str(destino), type="jpeg", quality=92)
            out.append(destino)
        nav.close()
    return out


if __name__ == "__main__":
    datos = json.loads(redes.ig.DATOS.read_text(encoding="utf-8"))
    dis = sys.argv[1] if len(sys.argv) > 1 else "editorial"
    carpeta = Path(sys.argv[2]) if len(sys.argv) > 2 else redes.SALIDA / "posts"
    it = contenido({"diseno": dis, "post_tema": "ranking:trigo"}, datos, {"publicado": {l["id"]: l.get("fecha") for l in datos["lonjas"]}}, date.today())
    print(render(it, carpeta))
