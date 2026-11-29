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


def bajar(url: str, **kw):
    """GET normal; si el servidor no manda su certificado intermedio (le pasa a opendata.jcyl.es), se descarga de la
    dirección «CA Issuers» que trae el propio certificado y se verifica la conexión completa con él (nunca sin verificar)."""
    import requests
    try:
        return requests.get(url, headers={**CABECERAS, **kw.pop("headers", {})}, timeout=60, **kw)
    except requests.exceptions.SSLError as e:
        if "unable to get local issuer" not in str(e):
            raise
        fallo = getattr(e, "request", None)
        return requests.get(url, headers={**CABECERAS, **kw.pop("headers", {})}, timeout=60,
                            verify=_bundle_con_intermedio(fallo.url if fallo is not None else url), **kw)


_BUNDLES: dict[str, str] = {}


def _bundle_con_intermedio(url: str) -> str:
    import ssl
    import tempfile
    from urllib.parse import urlsplit

    import certifi
    import requests
    from cryptography import x509
    from cryptography.hazmat.primitives.serialization import Encoding
    from cryptography.x509.oid import AuthorityInformationAccessOID, ExtensionOID
    host = urlsplit(url).hostname
    if host in _BUNDLES:
        return _BUNDLES[host]
    pem, extra = ssl.get_server_certificate((host, 443)), []
    cert = x509.load_pem_x509_certificate(pem.encode())
    for _ in range(3):                                         # sube por la cadena hasta llegar a una raíz conocida
        try:
            aia = cert.extensions.get_extension_for_oid(ExtensionOID.AUTHORITY_INFORMATION_ACCESS).value
        except x509.ExtensionNotFound:
            break
        urls = [d.access_location.value for d in aia if d.access_method == AuthorityInformationAccessOID.CA_ISSUERS]
        if not urls:
            break
        der = requests.get(urls[0], timeout=30).content
        from cryptography.hazmat.primitives.serialization import pkcs7
        for cargar in (lambda b: [x509.load_der_x509_certificate(b)], lambda b: [x509.load_pem_x509_certificate(b)],
                       pkcs7.load_der_pkcs7_certificates, pkcs7.load_pem_pkcs7_certificates):
            try:
                lote = cargar(der)
                break
            except ValueError:
                lote = []
        if not lote:
            break
        extra += [c.public_bytes(Encoding.PEM).decode() for c in lote]
        cert = lote[-1]
        if cert.issuer == cert.subject:
            break
    f = tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False)
    f.write(open(certifi.where(), encoding="utf-8").read() + "\n" + "\n".join(extra))
    f.close()
    print(f"[normativa] {host}: añadido(s) {len(extra)} certificado(s) intermedio(s) de su emisor")
    _BUNDLES[host] = f.name
    return f.name


def muestra():
    r = bajar(BOCYL_CSV)
    print("BOCYL", r.status_code, r.headers.get("content-type"), len(r.content), "bytes")
    txt = r.content.decode("utf-8-sig", errors="replace")
    for i, linea in enumerate(txt.splitlines()[:4]):
        print("  ", i, linea[:600])
    print("   filas:", txt.count("\n"))
    d = date.today()
    for _ in range(4):
        rb = bajar(BOE_API.format(fecha=d.strftime("%Y%m%d")), headers={"Accept": "application/json"})
        print("BOE", d, rb.status_code, len(rb.content))
        if rb.ok:
            j = rb.json()
            print(json.dumps(j, ensure_ascii=False)[:1500])
            break
        d -= timedelta(days=1)


if __name__ == "__main__":
    if "--muestra" in sys.argv:
        muestra()
