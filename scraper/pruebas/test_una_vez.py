"""Candado para no mandar dos veces el mismo aviso (scraper/una_vez.py)."""
import pytest

from conftest import _cargar


@pytest.fixture(scope="module")
def uv():
    return _cargar("una_vez")


class RedisFalso:
    def __init__(self, falla=False):
        self.claves, self.falla, self.llamadas = {}, falla, []

    def __call__(self, *args):
        self.llamadas.append(args)
        if self.falla:
            raise RuntimeError("Upstash caído")
        if args[0] == "SET":
            _, k, v, nx, ex, seg = args
            assert nx == "NX" and ex == "EX" and int(seg) >= 60
            if k in self.claves:
                return None
            self.claves[k] = v
            return "OK"
        if args[0] == "DEL":
            return 1 if self.claves.pop(args[1], None) else 0


def test_la_primera_pasada_manda_y_la_segunda_no(uv):
    r = RedisFalso()
    assert uv.reservar("tratar:2026-12-30", 20, r) is True
    assert uv.reservar("tratar:2026-12-30", 20, r) is False          # el otro reloj, más tarde: no manda
    assert uv.reservar("tratar:2026-12-31", 20, r) is True           # otro día, sí
    assert r.llamadas[0] == ("SET", "una-vez:tratar:2026-12-30", "1", "NX", "EX", "72000")


def test_si_el_envio_falla_se_suelta_para_que_lo_intente_otra(uv):
    r = RedisFalso()
    assert uv.reservar("informe:2026-W53", 150, r)
    uv.soltar("informe:2026-W53", r)
    assert uv.reservar("informe:2026-W53", 150, r)


def test_sin_upstash_o_caido_deja_pasar(uv, monkeypatch):
    for k in ("UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    assert uv.reservar("recordatorios:2026-12-30", 20) is True        # sin configurar: mejor repetido que ninguno
    assert uv.reservar("recordatorios:2026-12-30", 20, RedisFalso(falla=True)) is True
    uv.soltar("x", RedisFalso(falla=True))                             # no rompe


def test_linea_de_ordenes(uv, monkeypatch):
    monkeypatch.setattr(uv, "reservar", lambda c, h: c == "libre")
    assert uv.main(["reservar", "libre", "20"]) == 0
    assert uv.main(["reservar", "ocupada", "20"]) == uv.YA_HECHO
    assert uv.main(["reservar", "con espacios y ; cosas"]) == 0      # mal llamada: nunca bloquea un envío
    assert uv.main([]) == 0
