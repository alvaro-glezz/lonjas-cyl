"""Mercados de fuera: precios de la Comisión Europea y WASDE del USDA (con copias fijas de las fuentes)."""
import json
from datetime import date
from pathlib import Path

import mundo

F = Path(__file__).parent / "fixtures" / "mundo"


def test_precio_formatos():
    assert mundo.precio("€296,22") == 296.22
    assert mundo.precio("€1.234,50") == 1234.5
    assert mundo.precio("€5.000,00") is None            # 5000 €/t no es un precio de cereal: se descarta
    assert mundo.precio("") is None and mundo.precio("n.d.") is None
    assert mundo.precio(250) == 250.0


def test_resumen_ue():
    ue = mundo.resumir_ue(json.loads((F / "agrifood-cereales.json").read_text(encoding="utf-8")))
    assert ue["semana"] == {"ini": "2026-11-16", "fin": "2026-11-22"}
    trigo = next(p for p in ue["productos"] if p["id"] == "trigo-pienso")
    vall = next(e for e in trigo["espana"] if e["plaza"] == "Valladolid")
    assert vall == {"plaza": "Valladolid", "cyl": True, "precio": 243.11, "ant": 243.24, "fase": "salida de almacén"}
    assert [e["precio"] for e in trigo["espana"]] == sorted((e["precio"] for e in trigo["espana"]), reverse=True)
    assert not next(e for e in trigo["espana"] if e["plaza"] == "Zaragoza")["cyl"]
    # León y Lleida salen con su nombre en español
    maiz = next(p for p in ue["productos"] if p["id"] == "maiz")
    assert any(e["plaza"] == "León" for e in maiz["espana"])
    # países: Francia en puerto, y la media de España con sus plazas
    pan = next(p for p in ue["productos"] if p["id"] == "trigo-panificable")
    fr = next(x for x in pan["paises"] if x["pais"] == "Francia")
    assert fr["fases"] == ["puesto en puerto"] and fr["plazas"] == 2


def test_resumen_ue_descarta_basura():
    assert mundo.resumir_ue([]) is None
    assert mundo.resumir_ue([{"productName": "Feed wheat", "unit": "TONNES", "price": "x", "memberStateCode": "ES",
                              "beginDate": "16/11/2026", "endDate": "22/11/2026"}]) is None
    assert mundo.resumir_ue([{"productName": "Rice", "unit": "TONNES", "price": "€300,00", "memberStateCode": "IT",
                              "beginDate": "16/11/2026", "endDate": "22/11/2026"}]) is None


def test_wasde():
    w = mundo.leer_wasde((F / "wasde1126.txt").read_text(encoding="utf-8"))
    assert w["numero"] == 677 and w["mes"] == "2026-11"
    assert w["url"].endswith("wasde1126.pdf")
    trigo = next(c for c in w["cultivos"] if c["id"] == "trigo")
    assert trigo["campana"] == "2026/27"
    mundo_ = trigo["filas"][0]
    assert mundo_ == {"zona": "Mundo", "prod": 827.51, "prod_ant": 822.39, "export": 208.66, "stocks": 280.82, "stocks_ant": 276.04}
    ue = next(f for f in trigo["filas"] if f["zona"] == "Unión Europea")
    assert ue["prod"] == 133.0
    assert trigo["anterior"] == {"campana": "2025/26", "prod": 844.03, "stocks": 282.86}
    assert {c["id"] for c in w["cultivos"]} == {"trigo", "maiz", "soja"}
    assert mundo.leer_wasde("texto sin wasde") is None


def test_actualizar_conserva_lo_bueno_si_falla(tmp_path, monkeypatch):
    salida = tmp_path / "mundo.json"
    salida.write_text(json.dumps({"europa": {"semana": {"fin": "2026-11-15"}}, "wasde": {"mes": "2026-10"}}), encoding="utf-8")
    monkeypatch.setattr(mundo, "SALIDA", salida)
    monkeypatch.setattr(mundo, "bajar_ue", lambda hoy: (_ for _ in ()).throw(RuntimeError("HTTP 500")))
    monkeypatch.setattr(mundo, "bajar_wasde", lambda hoy: (F / "wasde1126.txt").read_text(encoding="utf-8"))
    r = mundo.actualizar(date(2026, 11, 29))
    guardado = json.loads(salida.read_text(encoding="utf-8"))
    assert guardado["europa"] == {"semana": {"fin": "2026-11-15"}}     # se conserva la semana anterior
    assert guardado["wasde"]["mes"] == "2026-11"
    assert any("HTTP 500" in a for a in r["avisos"])
