"""Aviso de horas para tratar (scraper/tratar.py): mismo criterio que la web (tiempo.js)."""
from datetime import date

from conftest import _cargar

tr = _cargar("tratar")


def _H(dia, viento_por_hora, lluvia_por_hora=None, temp=15, hum=70):
    horas = [f"{dia}T{h:02d}:00" for h in range(24)]
    return {"time": horas, "temperature_2m": [temp] * 24, "relative_humidity_2m": [hum] * 24,
            "precipitation": lluvia_por_hora or [0] * 24, "precipitation_probability": [0] * 24,
            "wind_speed_10m": viento_por_hora, "wind_gusts_10m": [v * 1.5 for v in viento_por_hora],
            "is_day": [1 if 8 <= h <= 18 else 0 for h in range(24)]}


def test_delta_t_coincide_con_la_web():
    assert round(tr.delta_t(20, 50), 1) == 6.3 and round(tr.delta_t(30, 20), 1) == 14.1


def test_ventana_y_mensaje():
    viento = [5] * 24
    for h in range(13, 24):
        viento[h] = 30                                    # por la tarde, viento fuerte
    horas = tr.calificar(_H("2026-12-01", viento))
    assert tr.ventanas([h for h in horas if 6 <= h["hora"] <= 21])[0] == (7, 13)
    m = tr.mensaje({"n": "Peñafiel", "p": "Valladolid"}, horas, date(2026, 12, 1))
    assert "martes 1 de diciembre" in m and "de 7 a 13 h" in m and "baja tratar" in m


def test_sin_horas_buenas_explica_por_que():
    horas = tr.calificar(_H("2026-12-01", [30] * 24))
    m = tr.mensaje({"n": "Peñafiel", "p": "Valladolid"}, horas, date(2026, 12, 1))
    assert "Sin buenas horas" in m and "viento" in m
