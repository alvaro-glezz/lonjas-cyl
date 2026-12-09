"""Locución de los reels de la campaña: se dice lo que se ve, con las unidades en palabras."""
from datetime import date

from conftest import _cargar
from test_redes import _datos

locucion = _cargar("locucion")
campana = _cargar("campana")


def test_unidades_y_fechas_en_palabras():
    assert locucion.decir("242 €/t (+5 €/t, 30 nov)") == "242 euros la tonelada, más 5 euros la tonelada, 30 de noviembre"
    assert locucion.decir("1,70 €/kg vivo · −0,05") == "1,70 euros el kilo vivo, menos 0,05"
    assert "sin cotización" in locucion.decir("s/c")
    assert locucion.decir("España, 3.ª de 17 países") == "España, tercera de 17 países"
    assert locucion.decir("lo que dice el USDA") == "lo que dice el Departamento de Agricultura de Estados Unidos"


def test_guion_solo_con_lo_que_se_ve():
    datos = _datos()
    hoy = date(2026, 11, 6)
    for tema, esc, gancho in campana.PLAN_2D:
        c = campana.escenas_2d(tema, esc, datos, hoy)
        if not c:
            continue
        g = locucion.guion(c[0], gancho, ficcion=tema.startswith("historia:"))
        assert g.startswith(locucion.decir(gancho)[:15]) and g.endswith(locucion.CIERRE)
        assert "€" not in g and "/t" not in g and "·" not in g and "?." not in g, g
        if tema.startswith("historia:"):
            assert "historia inventada" in g.lower()
        cifras_voz = {x for x in __import__("re").findall(r"\d+", g)}
        cifras_pantalla = {x for x in __import__("re").findall(r"\d+", str(c[0]) + gancho)}
        assert cifras_voz <= cifras_pantalla | {"25"}, (tema, cifras_voz - cifras_pantalla)


def test_los_reels_de_la_campana_llevan_voz_y_lo_dicen():
    datos = _datos()
    hoy = date(2026, 12, 10)
    it = campana.reel_2d(datos, hoy)
    if it:
        assert it["voz"] and it["guion"] and "Voz generada por ordenador" in it["texto"]
    it3 = campana.reel_3d(datos, hoy)
    if it3:
        assert it3["voz"] and it3["guion"]
