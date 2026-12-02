"""Campaña de diciembre: 2 reels (2D y 3D) y 1 post al día, sin repetir diseño ni tema."""
from datetime import date, datetime, timedelta

from conftest import _cargar
from test_redes import _datos

campana = _cargar("campana")
redes = _cargar("redes")
temas = _cargar("temas")
posts = _cargar("posts")

DIAS = [date(2026, 12, 3) + timedelta(days=i) for i in range(29)]


def test_plan_cubre_hasta_fin_de_ano():
    assert [campana.plan(d) is not None for d in DIAS] == [True] * 29
    assert campana.plan(date(2027, 1, 1)) is None and not campana.activa(date(2027, 1, 1))


def test_nada_se_repite_en_dias_seguidos():
    for a, b in zip(DIAS, DIAS[1:]):
        pa, pb = campana.plan(a), campana.plan(b)
        assert pa["estilo_2d"] != pb["estilo_2d"], (a, b)
        assert pa["diseno"] != pb["diseno"], (a, b)
        assert pa["escena_2d"] != pb["escena_2d"], (a, b)
        assert pa["tema_2d"] != pb["tema_2d"] and pa["post_tema"] != pb["post_tema"], (a, b)
        assert campana.ambiente_3d(a)[0] != campana.ambiente_3d(b)[0], (a, b)
        assert campana.ambiente_3d(a)[1] != campana.ambiente_3d(b)[1]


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
    assert redes.franja_pendiente(datetime(2027, 1, 4, 17, 50), {}, date(2027, 1, 4)) == "historia"  # en enero vuelve todo


def test_reel_2d_con_datos_reales():
    datos = _datos()
    hoy = date(2026, 11, 6)
    esc, lineas = temas.ranking(datos, hoy, "trigo", tipo="camino")
    r = redes.ranking(datos, "trigo", hoy)
    assert [i["valor"] for i in esc[0]["items"]] == [p["act"] for _, p in r["filas"]][:7]
    assert esc[0]["items"][0]["destacar"]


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
