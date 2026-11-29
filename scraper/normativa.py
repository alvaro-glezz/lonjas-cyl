"""Normativa agraria de Castilla y León: disposiciones del BOCYL (datos abiertos de la Junta, CSV diario, CC BY 4.0)
y del BOE (API de datos abiertos, sumario diario en JSON) que tocan al campo de CyL.

  python scraper/normativa.py --muestra      lee las fuentes y enseña su formato (para comprobarlo desde GitHub)
"""
from __future__ import annotations

import csv
import io
import json
import sys
from datetime import date, timedelta

BOCYL_CSV = "https://datosabiertos.jcyl.es/web/jcyl/risp/es/sector-publico/bocyl/1284948181134.csv"
BOE_API = "https://www.boe.es/datosabiertos/api/boe/sumario/{fecha}"
CABECERAS = {"User-Agent": "AppLonjasCyL/1.0 (+https://lonjas-cyl-khaki.vercel.app/)"}


def muestra():
    import requests
    r = requests.get(BOCYL_CSV, headers=CABECERAS, timeout=60)
    print("BOCYL", r.status_code, r.headers.get("content-type"), len(r.content), "bytes")
    txt = r.content.decode("utf-8-sig", errors="replace")
    for i, linea in enumerate(txt.splitlines()[:4]):
        print("  ", i, linea[:600])
    print("   filas:", txt.count("\n"))
    d = date.today()
    for _ in range(4):
        rb = requests.get(BOE_API.format(fecha=d.strftime("%Y%m%d")), headers={**CABECERAS, "Accept": "application/json"}, timeout=60)
        print("BOE", d, rb.status_code, len(rb.content))
        if rb.ok:
            j = rb.json()
            print(json.dumps(j, ensure_ascii=False)[:1500])
            break
        d -= timedelta(days=1)


if __name__ == "__main__":
    if "--muestra" in sys.argv:
        muestra()
