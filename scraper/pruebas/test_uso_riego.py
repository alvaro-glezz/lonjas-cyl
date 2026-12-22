"""Vídeos 3D del simulador de riego (23–30 dic 2026): uno al día, cada uno con su plantilla."""
import json
import sys
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "scraper"))
import reels30  # noqa: E402


def _items():
    return [reels30.item_extra(n, date.fromisoformat(f), "13:30") for f, n in reels30.FECHAS_USO.items()]


def test_ocho_videos_programados_a_las_14_30():
    prog = {p["fecha"]: p for p in json.loads((RAIZ / "data" / "programados.json").read_text())["programados"]}
    assert len(reels30.FECHAS_USO) == 8
    for f, n in reels30.FECHAS_USO.items():
        assert prog[f]["nombre"] == n and prog[f]["hora_utc"] == "13:30"


def test_cada_video_con_plantilla_distinta():
    plantillas = [(i["spec"]["ambiente"], i["spec"].get("espejo", False), tuple(e["tipo"] for e in i["spec"]["escenas"])) for i in _items()]
    assert len(set(plantillas)) == 8 and len({p[0] for p in plantillas}) == 8


def test_voz_texto_y_llamada():
    for f, i in zip(reels30.FECHAS_USO, _items()):
        assert i["voz"] and i["guion"].endswith("en Lonjas Castilla y León.") and "precios de verdad" not in i["guion"]
        assert i["texto"].count(reels30.LLAMADA_RIEGO) == 1 and "t.me" not in i["texto"]
        assert 15 <= sum(e["dur"] for e in i["spec"]["escenas"]) <= 26, f
        if reels30.USO_RIEGO[reels30.FECHAS_USO[f]]["ficcion"]:
            assert "inventada" in i["texto"] and "inventada" in i["guion"]
