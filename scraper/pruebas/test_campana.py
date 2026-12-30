"""Campaña de diciembre: 2 reels (2D y 3D) y 1 post al día, sin repetir diseño ni tema."""
from datetime import date, datetime, timedelta
from pathlib import Path

from conftest import _cargar
from test_redes import _datos

campana = _cargar("campana")
redes = _cargar("redes")
temas = _cargar("temas")
posts = _cargar("posts")

DIAS = [date(2026, 12, 3) + timedelta(days=i) for i in range(12)]          # 3–14 dic: post + reel 2D + reel 3D
PLAN30 = [date(2026, 12, 10) + timedelta(days=i) for i in range(30)]       # el plan de crecimiento tal como se diseñó
CONV = [date(2026, 12, 15) + timedelta(days=i) for i in range(25)]         # 15 dic – 8 ene: plan de conversión
DOS_D = {"portada", "barras", "pizarra", "notas", "consejo", "camino", "dato", "curva", "cierre"}
TRES_D = {"portada", "barras", "flechas", "curva", "tarjetas", "movil", "mesa", "podio", "marcador", "cierre"}


def test_plan_cubre_hasta_el_8_de_enero():
    assert [campana.plan(d) is not None for d in DIAS] == [True] * 12
    assert all(campana.plan(d) is None and campana.activa(d) for d in CONV)          # desde el 15 dic, ni post ni 2D
    assert campana.activa(date(2027, 1, 10)) and not campana.activa(date(2027, 1, 11))     # alargada al 10 ene (3 reels al día)
    assert len(campana.PLAN_2D) == len(campana.PLAN_3D) == len(campana.POST_PLAN) == 30


def test_cada_video_con_plantilla_distinta():
    estilos, ambientes = campana._REPARTO
    dos = list(zip(estilos, [x[1] for x in campana.PLAN_2D]))
    tres = [(a, i % 2 == 1, x[1]) for i, (a, x) in enumerate(zip(ambientes, campana.PLAN_3D))]
    assert len(set(dos)) == 30 and len(set(tres)) == 30
    for i in range(30):
        assert estilos[i] != ambientes[i]
    for i in range(28):                                          # ni el estilo ni el ambiente vuelven en 3 días
        assert len(set(estilos[i:i + 3])) == 3 and len(set(ambientes[i:i + 3])) == 3
    assert set(campana.ESTILOS_2D) | {"navidad"} <= set(_estilos_js()) and set(campana.AMBIENTES_3D) | {"navidad"} <= set(_ambientes_js())


def _estilos_js():
    import re
    from pathlib import Path
    js = (Path(campana.__file__).parent / "dos" / "escena.js").read_text(encoding="utf-8")
    return re.findall(r"^  ([a-z]+):\s*\{ fondo:", js, re.M)


def _ambientes_js():
    import re
    from pathlib import Path
    js = (Path(campana.__file__).parent / "tres" / "escena.js").read_text(encoding="utf-8")
    return re.findall(r"^  ([a-z]+):\s*\{ cielo:", js, re.M)


def test_los_hooks_van_en_la_portada():
    datos = _datos()
    hoy = date(2026, 11, 6)
    for i, (tema, esc, gancho) in enumerate(campana.PLAN_2D):
        assert 10 <= len(gancho) <= 70, gancho
        c = campana.escenas_2d(tema, esc, datos, hoy)
        if c:
            assert {e["tipo"] for e in c[0]} <= DOS_D, (tema, [e["tipo"] for e in c[0]])
    for tema, tipo, gancho in campana.PLAN_3D:
        c = campana.escenas_3d(tema, tipo, datos, hoy)
        if c:
            assert {e["tipo"] for e in c[0]} <= TRES_D, (tema, [e["tipo"] for e in c[0]])


def test_nada_se_repite_en_dias_seguidos():
    for a, b in zip(DIAS, DIAS[1:]):
        pa, pb = campana.plan(a), campana.plan(b)
        assert pa["estilo_2d"] != pb["estilo_2d"], (a, b)
        assert pa["diseno"] != pb["diseno"], (a, b)
        assert pa["escena_2d"] != pb["escena_2d"], (a, b)
        assert pa["tema_2d"] != pb["tema_2d"] and pa["post_tema"] != pb["post_tema"], (a, b)
        assert campana.ambiente_3d(a)[0] != campana.ambiente_3d(b)[0], (a, b)
        assert campana.ambiente_3d(a)[1] != campana.ambiente_3d(b)[1]
        if a >= PLAN30[0] and campana.plan_3d(b):
            assert campana.plan_3d(a)["tema"] != campana.plan_3d(b)["tema"], (a, b)


def test_el_mismo_dia_no_repite_tema():
    for d in DIAS:
        p, t3 = campana.plan(d), campana.tema_3d(d)
        assert not campana._choca(p["tema_2d"], t3), d
        assert p["tema_2d"] != p["post_tema"], d


def test_solo_tres_franjas_en_diciembre():
    hoy = date(2026, 12, 6)                                          # domingo
    assert redes.franja_pendiente(datetime(2026, 12, 6, 6, 50), {}, hoy) == "manana"
    assert redes.franja_pendiente(datetime(2026, 12, 6, 12, 20), {}, hoy) == "reel"
    assert redes.franja_pendiente(datetime(2026, 12, 7, 17, 50), {}, date(2026, 12, 7)) is None    # ni historia ni tarde
    assert redes.franja_pendiente(datetime(2026, 12, 7, 19, 30), {}, date(2026, 12, 7)) == "diario"
    hoy = date(2027, 1, 7)                                           # plan de conversión: sesión de la tarde y reel 3D
    assert redes.franja_pendiente(datetime(2027, 1, 7, 7, 0), {}, hoy) is None
    assert redes.franja_pendiente(datetime(2027, 1, 7, 12, 20), {}, hoy) is None
    assert redes.franja_pendiente(datetime(2027, 1, 7, 17, 50), {}, hoy) == "tarde"
    assert redes.franja_pendiente(datetime(2027, 1, 11, 17, 50), {}, date(2027, 1, 11)) == "historia"  # el 11 de enero vuelve todo


def test_reel_2d_con_datos_reales():
    datos = _datos()
    hoy = date(2026, 11, 6)
    esc, lineas = temas.ranking(datos, hoy, "trigo", tipo="camino")
    r = redes.ranking(datos, "trigo", hoy)
    assert [i["valor"] for i in esc[0]["items"]] == [p["act"] for _, p in r["filas"]][:7]
    assert esc[0]["items"][0]["destacar"]


def test_historias_son_ficcion_y_sin_cifras():
    datos = _datos()
    hoy = date(2026, 11, 6)
    for clave, (titulo, tema_dato, items) in temas.HISTORIAS.items():
        assert not any(ch.isdigit() for it in items for ch in it["texto"].replace("25 toneladas", "").replace("1 de enero", "")), clave
        r = temas.historia(clave, datos, hoy)
        if r:
            assert temas.AVISO_FICCION in r[1] and r[0][0]["tipo"] == "consejo"
            r3 = temas.historia(clave, datos, hoy, tres=True)
            assert r3[0][0]["tipo"] == "tarjetas" and r3[0][0]["sub"] == "Historia inventada"


def test_adivina_y_peor_semana_con_datos_reales():
    datos = _datos()
    hoy = date(2026, 11, 6)
    r = redes.ranking(datos, "trigo", hoy)
    esc, lineas = temas.adivina(datos, hoy, "trigo")
    assert esc[0]["tipo"] == "dato" and esc[0]["valor"] == r["filas"][0][1]["act"]
    esc3, _ = temas.adivina(datos, hoy, "trigo", tres=True)
    assert esc3[0]["tipo"] == "marcador"
    t = temas.tarde(datos, hoy, "trigo")
    if t:
        import reels30
        pts = reels30.serie(datos, "trigo", hoy)[2]
        dif = (max(v for _, v in pts) - min(v for _, v in pts)) * 25
        assert t[0][1]["valor"] == round(dif)


def test_consejos_sin_cifras_de_precio():
    for clave in temas.CONSEJOS:
        esc, lineas = temas.consejo(clave)
        assert esc[0]["tipo"] == "consejo" and 2 <= len(esc[0]["items"]) <= 4
        assert "€" not in " ".join(i["texto"] for i in esc[0]["items"])


def test_post_de_sesiones_marca_las_lonjas():
    datos = _datos()
    hoy = date.fromisoformat(max(l["fecha"] for l in datos["lonjas"] if l.get("fecha")))
    it = posts.contenido({"diseno": "bloques", "post_tema": "semana"}, datos, {}, hoy)
    assert it["tipo"] == "post" and it["lonjas"] and len(it["imagenes"]) == len(it["slides"]) >= 3
    assert it["slides"][0]["clase"] == "portada" and it["slides"][-1]["clase"] == "cierre"
    for i, d in enumerate(it["slides"]):
        h = posts.diapositiva(d, "bloques", "Lunes", i + 1, len(it["slides"]))
        assert "LONJAS CyL" in h and "<script" not in h


def test_diapositivas_escapan_el_texto():
    h = posts.diapositiva({"clase": "tarjeta", "titulo": "<b>x</b>", "texto": "a & b"}, "oscuro", "hoy", 1, 2)
    assert "&lt;b&gt;" in h and "a &amp; b" in h


# ---------- plan de conversión (15 dic – 8 ene) ----------

def test_conversion_un_reel_al_dia_y_descanso_el_domingo():
    assert len(campana.PLAN_CONV) == 25 and sorted(campana.PLAN_CONV) == [d.isoformat() for d in CONV]
    for d in CONV:
        assert campana.franjas(d) == (("extra", "tarde", "diario") if d >= campana.INICIO_TRIPLE else ("tarde", "diario"))
        if d.weekday() == 6 or d == date(2027, 1, 1):
            assert campana.descanso(d) and campana.plan_3d(d) is None
        else:
            p = campana.plan_3d(d)
            assert p and p["conversion"] and 10 <= len(p["gancho"]) <= 70, d


def test_conversion_plantillas_sin_repetir():
    reels = [campana.plan_3d(d) for d in CONV if campana.plan_3d(d)]
    plantillas = [(p["ambiente"], p["espejo"], p["tipo"]) for p in reels]
    assert len(set(plantillas)) == len(plantillas)
    for a, b, c in zip(reels, reels[1:], reels[2:]):
        assert len({a["ambiente"], b["ambiente"], c["ambiente"]}) == 3
    assert {p["ambiente"] for p in reels} <= set(_ambientes_js())


def test_conversion_reel_corto_y_una_sola_llamada():
    datos = _datos()
    hoy = date.fromisoformat(max(l["fecha"] for l in datos["lonjas"] if l.get("fecha")))
    orig = dict(campana.PLAN_CONV)
    try:
        for tema, tipo in (("gasoleo-marcador", "marcador"), ("consejo:leer", "tarjetas"), ("historia:comprador", "tarjetas")):
            campana.PLAN_CONV[hoy.isoformat()] = (tema, tipo, "Gancho de prueba para el reel")
            campana._REPARTO_CONV[hoy.isoformat()] = ("dorado", False)
            orig_ini = campana.INICIO_CONV
            campana.INICIO_CONV = min(hoy, orig_ini)
            try:
                r = campana.reel_3d(datos, hoy)
            finally:
                campana.INICIO_CONV = orig_ini
            if not r:
                continue
            assert sum(e["dur"] for e in r["spec"]["escenas"]) <= campana.SEGUNDOS_CONV + 0.1, tema
            assert len(r["spec"]["escenas"]) <= campana.MAX_ESCENAS_CONV + 2
            assert r["texto"].count(campana.LLAMADA) == 1 and "t.me" not in r["texto"]
            assert r["texto"].index(campana.LLAMADA) < 200
    finally:
        campana.PLAN_CONV.clear(); campana.PLAN_CONV.update(orig)


def test_conversion_sesion_solo_si_hay_sesion_nueva():
    datos = _datos()
    hoy = date.fromisoformat(max(l["fecha"] for l in datos["lonjas"] if l.get("fecha")))
    it = campana.post_sesiones(datos, {}, hoy)
    assert it and it["lonjas"] and it["texto"].count(campana.LLAMADA) == 1 and "t.me" not in it["texto"]
    assert "sesión nueva" not in it["texto"].split("\n", 1)[0] or not it["slides"][0].get("grande")
    ya = {"publicado": {l["id"]: l["fecha"] for l in datos["lonjas"] if l.get("fecha")}}
    assert campana.post_sesiones(datos, ya, hoy) is None                          # sin sesión nueva, no hay carrusel
    assert "Voz generada" not in it["texto"]


def test_conversion_domingo_sin_reel_viejo():
    reels30 = _cargar("reels30")
    assert reels30.item(_datos(), date(2026, 12, 20)) is None


# ---------- 30 dic – 10 ene: tres reels 3D al día (historias/fabrica.py) ----------

def _fabrica():
    import importlib.util
    from pathlib import Path
    m = importlib.util.spec_from_file_location("fabrica", Path(__file__).resolve().parents[1] / "historias" / "fabrica.py")
    f = importlib.util.module_from_spec(m); m.loader.exec_module(f)
    return f


def test_triple_tres_reels_3d_distintos_cada_dia():
    fab = _fabrica()
    datos = _datos()
    hoy = date.fromisoformat(max(l["fecha"] for l in datos["lonjas"] if l.get("fecha")))
    vistos = set()
    for k in range(12):
        d = fab.INICIO + timedelta(days=k)
        assert campana.triple(d) and campana.franjas(d) == ("extra", "tarde", "diario")
        p = fab.plan(d)
        assert p["tarde"]["mundo"] != p["diario"]["mundo"]
        combo = [(x["mundo"], x["pareja"] % len(fab.POOL), x["guion"]) for x in p.values()]
        assert not vistos & set(combo); vistos |= set(combo)
        if d > fab.INICIO:
            assert d.isoformat() in fab.EXTRA
    fab.INICIO, fab.FIN = hoy, hoy + timedelta(days=11)            # con los datos de la prueba, salen con precios reales
    for f in ("tarde", "diario"):
        it = fab.item(f, hoy, datos)
        assert it and it["pagina"] == "historias/escena.html" and it["voz"] and it["spec"]["ficcion"]
        assert len(it["spec"]["personajes"]) == 2 and it["texto"].count("👉") == 1
    for estilo in ("monedas", "domino", "pixel", "papel", "silo", "cartera"):
        fab.EXTRA[hoy.isoformat()] = (estilo, "trigo")
        it = fab.extra(hoy, datos)
        assert it and it["pagina"] == fab.PAGINA[estilo] and it["voz"] and it["hora_utc"] == "13:30"
        assert (Path(__file__).resolve().parents[1] / it["pagina"]).exists() and it["texto"].count("👉") == 1
        assert it["spec"].get("datos") or it["spec"].get("cartel")
    fab.EXTRA[hoy.isoformat()] = ("papel", "maiz")                  # el papel dibuja una espiga: con maíz pasa a otro cereal
    it = fab.extra(hoy, datos)
    assert it is None or not it["id"].endswith("-maiz")
    assert set(e for e, _ in fab.EXTRA.values()) == {"monedas", "domino", "pixel", "papel", "silo", "cartera"}
