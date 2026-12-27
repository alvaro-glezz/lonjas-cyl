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


def test_videos_programados_a_las_14_30():
    prog = {p["fecha"]: p for p in json.loads((RAIZ / "data" / "programados.json").read_text())["programados"]}
    assert len(reels30.FECHAS_USO) == 5 and len(reels30.FECHAS_HISTORIAS) == 4
    for f, n in {**reels30.FECHAS_USO, **reels30.FECHAS_HISTORIAS}.items():
        assert prog[f]["nombre"] == n and prog[f]["hora_utc"] == "13:30"


def test_cada_video_con_plantilla_distinta():
    plantillas = [(i["spec"]["ambiente"], i["spec"].get("espejo", False), tuple(e["tipo"] for e in i["spec"]["escenas"])) for i in _items()]
    assert len(set(plantillas)) == 5 and len({p[0] for p in plantillas}) == 5


def test_voz_texto_y_llamada():
    for f, i in zip(reels30.FECHAS_USO, _items()):  # noqa: B905
        assert i["voz"] and i["guion"].endswith("en Lonjas Castilla y León.") and "precios de verdad" not in i["guion"]
        assert i["texto"].count(reels30.LLAMADA_RIEGO) == 1 and "t.me" not in i["texto"]
        assert 15 <= sum(e["dur"] for e in i["spec"]["escenas"]) <= 26, f
        if reels30.USO_RIEGO[reels30.FECHAS_USO[f]]["ficcion"]:
            assert "inventada" in i["texto"] and "inventada" in i["guion"]


def test_historias_3d_con_mundo_y_personajes_distintos():
    items = [reels30.item_extra(n, date.fromisoformat(f), "13:30") for f, n in reels30.FECHAS_HISTORIAS.items()]
    mundos = [(i["spec"]["mundo"]["tipo"], i["spec"]["mundo"]["hora"]) for i in items]
    assert len(set(mundos)) == 4
    nombres = [p["nombre"] for i in items for p in i["spec"]["personajes"]]
    assert len(nombres) == len(set(nombres)) == 8
    for i in items:
        sp = i["spec"]
        assert i["pagina"] == "historias/escena.html" and i["voz"] and "Lonjas Castilla y León" in i["guion"]
        assert sp["ficcion"] and "inventada" in i["texto"] and i["texto"].count(reels30.LLAMADA_RIEGO) == 1
        assert sp["planos"][0]["t0"] == 0 and sp["planos"][-1]["t1"] == sp["duracion"] and sp["cierre"]["t0"] < sp["duracion"]
        ids = {p["id"] for p in sp["personajes"]}
        assert all(a["quien"] in ids for a in sp["acciones"]) and all(b["quien"] in ids for b in sp["bocadillos"])
        for pl in sp["planos"]:                                  # los planos relativos apuntan a personajes que existen
            for k in ("desde", "hasta", "mira", "miraHasta"):
                v = pl.get(k)
                if isinstance(v, str):
                    assert v[1:] in ids
                elif isinstance(v, dict):
                    assert v["de"] in ids
        largo = reels30.ajustar(sp, 30.0)
        assert largo["duracion"] == 30.0 and largo["cierre"]["t0"] > sp["cierre"]["t0"]


def test_grabaciones_de_la_app():
    prog = {p["fecha"]: p for p in json.loads((RAIZ / "data" / "programados.json").read_text())["programados"]}
    for f, n in reels30.FECHAS_APP.items():
        assert prog[f]["nombre"] == n and prog[f]["hora_utc"] == "13:30"
        it = reels30.item_extra(n, date.fromisoformat(f), "13:30")
        assert it["tipo"] == "tres" and it["grabacion"] == n and it["voz"] and it["texto"].count(reels30.LLAMADA_RIEGO) == 1
