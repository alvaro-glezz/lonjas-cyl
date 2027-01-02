"""Gasóleo B (scraper/gasoleo.py): resumen por provincia a partir de la respuesta del Ministerio."""
import pytest

from conftest import _cargar


@pytest.fixture(scope="module")
def g():
    return _cargar("gasoleo")


def _est(prov, precio, rotulo="REPSOL", loc="ARÉVALO", venta="P"):
    return {"IDProvincia": prov, "PrecioProducto": precio, "Rótulo": rotulo, "Localidad": loc, "Municipio": loc,
            "Dirección": "CARRETERA N-VI, KM 120", "C.P.": "05200", "Horario": "L-D: 24H", "Latitud": "41,06",
            "Longitud (WGS84)": "-4,72", "Tipo Venta": venta}


def _resp():
    return {"Fecha": "08/11/2026 23:09:06", "ResultadoConsulta": "OK", "ListaEESSPrecio": [
        _est("05", "1,100"), _est("05", "1,050", "Nº 10.935", "MADRIGAL DE LAS ALTAS TORRES"), _est("05", "1,200"),
        _est("05", "0,990", venta="R"),            # venta restringida (cooperativa): no cuenta
        _est("05", ""), _est("05", "9,999"),        # sin precio / precio absurdo: fuera
        _est("28", "1,300"), _est("28", "1,250", "CEPSA", "MADRID")]}


def test_resumen_por_provincia(g):
    r = g.resumir(_resp())
    assert r["fecha"] == "2026-11-08T23:09" and r["unidad"] == "€/l"
    avila, madrid = r["provincias"]
    assert avila["nombre"] == "Ávila" and avila["cyl"] and avila["n"] == 3
    assert avila["media"] == 1.117 and avila["min"] == 1.05 and avila["max"] == 1.2
    b = avila["baratas"][0]
    assert b["precio"] == 1.05 and b["nombre"] == "Gasolinera de Madrigal de las Altas Torres"
    assert b["direccion"] == "Carretera N-vi, Km 120" or b["direccion"].startswith("Carretera")
    assert b["lat"] == 41.06 and b["lon"] == -4.72
    assert madrid["baratas"][0]["nombre"] == "Cepsa" and not madrid["cyl"]
    assert r["cyl"]["n"] == 3 and r["espana"]["n"] == 5 and r["espana"]["min"] == 1.05


def test_historial_un_punto_por_dia(g):
    r = g.resumir(_resp())
    h = g.anotar_historial({}, r)
    assert h["05"] == [["2026-11-08", 1.117, 1.05]] and h["cyl"][0][0] == "2026-11-08" and "es" in h
    r["provincias"][0]["media"] = 1.2
    h = g.anotar_historial(h, r)                      # misma fecha: se sustituye, no se duplica
    assert h["05"] == [["2026-11-08", 1.2, 1.05]]


def test_nombres_bonitos(g):
    assert g.bonito("AVENIDA CASTILLA LA MANCHA, 26") == "Avenida Castilla la Mancha, 26"
    assert g.bonito("Calle Mayor") == "Calle Mayor"
    assert g.nombre_gasolinera({"Rótulo": "", "Localidad": "TORO"}) == "Gasolinera de Toro"


def test_localidades(g):
    assert g.localidad("BAÑEZA (LA)") == "La Bañeza" and g.localidad("ROA") == "Roa" and g.localidad("Bañeza (la)") == "La Bañeza"


def test_pagina_para_google(g, tmp_path):
    import json
    from conftest import _cargar as cargar
    pag = cargar("paginas")
    r = g.resumir(_resp())
    html = pag.pagina_gasoleo(r, hoy="2026-11-09")
    assert "<h1>Precio del gasóleo agrícola (B) hoy por provincia</h1>" in html and "1,117" in html and "Madrigal" in html
    assert "Hoy el gasóleo" in html and "Se actualizan cada día" in html
    assert 'rel="canonical"' in html and "Ministerio" in html
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "gasoleo.json").write_text(json.dumps(r), encoding="utf-8")
    rutas = pag.generar({"lonjas": []}, tmp_path, {"plazos": []})
    assert "gasoleo-agricola/" in rutas and (tmp_path / "gasoleo-agricola" / "index.html").is_file()


def test_descarta_precios_anomalos(g):
    r = g.resumir({"Fecha": "08/11/2026 10:00:00", "ResultadoConsulta": "OK", "ListaEESSPrecio":
                   [_est("10", "1,700"), _est("10", "1,650"), _est("10", "1,690"), _est("10", "1,099", "BARATO SOSPECHOSO")]})
    p = r["provincias"][0]
    assert p["descartados"] == 1 and p["min"] == 1.65 and p["n"] == 3 and p["baratas"][0]["nombre"] != "Barato Sospechoso"


def test_todas_las_de_castilla_y_leon(g):
    resp = _resp()
    for i, e in enumerate(resp["ListaEESSPrecio"]):
        e["IDEESS"] = str(1000 + i)
    resp["ListaEESSPrecio"].append(_est("05", "1,500", "MUY BARATA"))      # >20 % por debajo: dudosa
    resp["ListaEESSPrecio"][-1]["IDEESS"] = "999"
    r = g.resumir(resp)
    avila, madrid = r["provincias"]
    assert "todas" in avila and "todas" not in madrid
    assert [x["precio"] for x in avila["todas"] if not x.get("dudoso")] == [1.05, 1.1, 1.2]
    assert any(x.get("dudoso") and x["id"] == "999" for x in avila["todas"])
    assert all(x["id"] for x in avila["todas"]) and avila["todas"][0]["municipio"]


def test_pagina_sin_hoy_si_los_datos_son_viejos(g):
    """Si el Ministerio no responde, la página no dice «hoy» y explica por qué (data/gasoleo-estado.json)."""
    from conftest import _cargar as cargar
    pag = cargar("paginas")
    r = g.resumir(_resp())                                            # datos del 8 nov
    est = {"ok": False, "motivo": "el servicio del Ministerio no funciona (error 503: servicio no disponible)", "comprobado": "2026-11-20T10:30"}
    html = pag.pagina_gasoleo(r, est, hoy="2026-11-20")
    assert "<h1>Precio del gasóleo agrícola (B) por provincia</h1>" in html and "Hoy el gasóleo" not in html
    assert "El 8 de noviembre de 2026 el gasóleo agrícola (B) costaba" in html and "error 503" in html and "1,117" in html
    sin_motivo = pag.pagina_gasoleo(r, None, hoy="2026-11-20")
    assert "no se han podido actualizar; se pondrán al día" in sin_motivo


def test_estado_del_servicio(g, tmp_path, monkeypatch):
    """gasoleo-estado.json: anota el fallo (con el error del Ministerio) y solo se reescribe si cambia algo o es otro día."""
    import json
    import subprocess
    from datetime import datetime
    monkeypatch.setattr(g, "ESTADO", tmp_path / "gasoleo-estado.json")
    err = subprocess.CalledProcessError(22, ["curl"], stderr=b"curl: (22) The requested URL returned error: 503\n")
    assert g.motivo(err) == "el servicio del Ministerio no funciona (error 503: servicio no disponible)"
    assert g.motivo(TimeoutError()) == "no se pudo conectar con el servicio del Ministerio"
    g.guardar_estado(False, g.motivo(err), datetime(2027, 1, 2, 10, 30))
    e = json.loads(g.ESTADO.read_text(encoding="utf-8"))
    assert e == {"ok": False, "motivo": "el servicio del Ministerio no funciona (error 503: servicio no disponible)", "comprobado": "2027-01-02T10:30"}
    g.guardar_estado(False, g.motivo(err), datetime(2027, 1, 2, 18, 40))          # mismo día y mismo fallo: no se toca
    assert json.loads(g.ESTADO.read_text(encoding="utf-8"))["comprobado"] == "2027-01-02T10:30"
    g.guardar_estado(False, g.motivo(err), datetime(2027, 1, 3, 1, 36))           # otro día: se anota la comprobación
    assert json.loads(g.ESTADO.read_text(encoding="utf-8"))["comprobado"] == "2027-01-03T01:36"
    g.guardar_estado(True, "", datetime(2027, 1, 3, 12, 40))                      # vuelve el servicio
    assert json.loads(g.ESTADO.read_text(encoding="utf-8")) == {"ok": True, "motivo": "", "comprobado": "2027-01-03T12:40"}


def test_si_falla_no_toca_los_precios(g, tmp_path, monkeypatch):
    import json
    import subprocess
    for nombre in ("SALIDA", "HISTORIAL", "ESTADO"):
        monkeypatch.setattr(g, nombre, tmp_path / f"{nombre}.json")
    g.SALIDA.write_text('{"fecha": "2026-12-01T23:18"}', encoding="utf-8")
    def falla():
        raise subprocess.CalledProcessError(22, ["curl"], stderr=b"curl: (22) The requested URL returned error: 503")
    monkeypatch.setattr(g, "descargar", falla)
    assert g.main() == 0
    assert g.SALIDA.read_text(encoding="utf-8") == '{"fecha": "2026-12-01T23:18"}' and not g.HISTORIAL.exists()
    assert json.loads(g.ESTADO.read_text(encoding="utf-8"))["ok"] is False
