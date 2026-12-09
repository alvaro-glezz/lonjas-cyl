"""Campaña de diciembre: 2 reels (2D y 3D) y 1 post al día, sin repetir diseño ni tema."""
from datetime import date, datetime, timedelta

from conftest import _cargar
from test_redes import _datos

campana = _cargar("campana")
redes = _cargar("redes")
temas = _cargar("temas")
posts = _cargar("posts")

DIAS = [date(2026, 12, 3) + timedelta(days=i) for i in range(37)]
PLAN30 = [date(2026, 12, 10) + timedelta(days=i) for i in range(30)]
DOS_D = {"portada", "barras", "pizarra", "notas", "consejo", "camino", "dato", "curva", "cierre"}
TRES_D = {"portada", "barras", "flechas", "curva", "tarjetas", "movil", "mesa", "podio", "marcador", "cierre"}


def test_plan_cubre_hasta_el_8_de_enero():
    assert [campana.plan(d) is not None for d in DIAS] == [True] * 37
    assert campana.plan(date(2027, 1, 9)) is None and not campana.activa(date(2027, 1, 9))
    assert len(campana.PLAN_2D) == len(campana.PLAN_3D) == len(campana.POST_PLAN) == 30


def test_cada_video_con_plantilla_distinta():
    dos = [(campana.plan(d)["estilo_2d"], campana.plan(d)["escena_2d"]) for d in PLAN30]
    tres = [(campana.plan_3d(d)["ambiente"], campana.plan_3d(d)["espejo"], campana.plan_3d(d)["tipo"]) for d in PLAN30]
    assert len(set(dos)) == 30 and len(set(tres)) == 30
    for d in PLAN30:
        assert campana.plan(d)["estilo_2d"] != campana.plan_3d(d)["ambiente"], d
    for a, b, c in zip(PLAN30, PLAN30[1:], PLAN30[2:]):          # ni el estilo ni el ambiente vuelven en 3 días
        assert len({campana.plan(x)["estilo_2d"] for x in (a, b, c)}) == 3
        assert len({campana.plan_3d(x)["ambiente"] for x in (a, b, c)}) == 3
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
        if a >= PLAN30[0]:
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
    assert redes.franja_pendiente(datetime(2027, 1, 7, 17, 50), {}, date(2027, 1, 7)) is None          # hasta el 8 de enero, no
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
