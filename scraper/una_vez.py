"""Candado para no mandar dos veces el mismo aviso.

Las tareas que mandan mensajes (horas para tratar, recordatorios de plazos, comentario semanal) pueden arrancar dos
veces el mismo día: el reloj de Vercel (api/_reloj.js) y, de reserva, el de GitHub, que a veces llega con horas de
retraso. La primera pasada reserva la clave en Upstash y manda; la segunda ve la reserva y no manda nada.

  python scraper/una_vez.py reservar <clave> <horas>   sale con 0 si esta pasada es la primera (y la reserva);
                                                       con 3 si otra ya la hizo
  python scraper/una_vez.py soltar <clave>             quita la reserva (si el envío falló, para que lo intente otra)

En la tarea:  if python scraper/una_vez.py reservar "tratar:$(TZ=Europe/Madrid date +%F)" 20; then
                python scraper/tratar.py --enviar || { python scraper/una_vez.py soltar "tratar:…"; exit 1; }
              fi
Upstash: SET <clave> 1 NX EX <segundos>. Sin Upstash, o si no responde, deja pasar: mejor un aviso repetido que
ninguno. Necesita UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN (o KV_REST_API_*).
"""
from __future__ import annotations

import os
import re
import sys

YA_HECHO = 3
PREFIJO = "una-vez:"


def _redis():
    url = (os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL") or "").strip()
    token = (os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN") or "").strip()
    if not url.startswith("https://") or not token:
        return None
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from avisos_telegram import Redis
    return Redis(url, token)


def reservar(clave: str, horas: float, r=None) -> bool:
    """True si esta pasada es la primera (o no hay forma de saberlo); False si otra ya reservó la clave."""
    try:
        r = r if r is not None else _redis()
        if r is None:
            print(f"[una vez] Sin Upstash: no puedo comprobar «{clave}», se manda igual.")
            return True
        ok = r("SET", PREFIJO + clave, "1", "NX", "EX", str(max(60, int(horas * 3600))))
        if ok == "OK":
            print(f"[una vez] «{clave}»: primera pasada, se manda.")
            return True
        print(f"[una vez] «{clave}»: ya lo mandó otra pasada; esta no manda nada.")
        return False
    except Exception as e:  # noqa: BLE001 - el candado nunca debe impedir el envío
        print(f"[una vez] No se pudo comprobar «{clave}» ({type(e).__name__}): se manda igual.")
        return True


def soltar(clave: str, r=None) -> None:
    try:
        r = r if r is not None else _redis()
        if r is not None:
            r("DEL", PREFIJO + clave)
            print(f"[una vez] «{clave}»: reserva quitada.")
    except Exception as e:  # noqa: BLE001
        print(f"[una vez] No se pudo quitar «{clave}» ({type(e).__name__}).")


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] in ("reservar", "soltar") and re.fullmatch(r"[A-Za-z0-9:_.-]{1,100}", argv[1]):
        if argv[0] == "soltar":
            soltar(argv[1])
            return 0
        try:
            horas = float(argv[2]) if len(argv) > 2 else 20.0
        except ValueError:
            horas = 20.0
        return 0 if reservar(argv[1], horas) else YA_HECHO
    print(__doc__)
    return 0          # mal llamado: deja pasar (nunca bloquea un envío por un error de la tarea)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
