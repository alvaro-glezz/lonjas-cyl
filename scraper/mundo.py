"""Mercados de fuera de Castilla y León, solo con fuentes públicas que permiten reutilizar los datos:

  - Comisión Europea (Agri-food Data Portal, API pública): precios semanales de cereales que notifica cada Estado
    miembro (en España los manda el Ministerio de Agricultura, por plazas: Valladolid, Burgos, Zaragoza, Albacete…).
  - USDA (WASDE, informe mensual de oferta y demanda mundial; obra del Gobierno de EE. UU., dominio público):
    cosecha y existencias finales mundiales de trigo, maíz y soja, con el cambio respecto al mes anterior.

  python scraper/mundo.py            actualiza data/mundo.json
  python scraper/mundo.py --muestra  descarga y enseña un resumen sin guardar nada

Si una fuente falla, se conserva lo último bueno de esa fuente (no se borra nada).
"""
from __future__ import annotations

import json
import re
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "data" / "mundo.json"

API_UE = "https://api.tech.ec.europa.eu/agrifood/api/cereal/prices"
WEB_UE = "https://agridata.ec.europa.eu/extensions/DataPortal/cereals.html"
WASDE_TXT = "https://www.usda.gov/oce/commodity/wasde/wasde{mmaa}.txt"
WASDE_PDF = "https://www.usda.gov/oce/commodity/wasde/wasde{mmaa}.pdf"
WASDE_WEB = "https://www.usda.gov/oce/commodity/wasde"

# La API de la Comisión a veces responde 500 a algunos clientes y no a otros: se prueba con varios, sin saltarse nada.
AGENTES = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "AppLonjasCyL/1.0 (+https://lonjas-cyl-khaki.vercel.app/)",
]

PRODUCTOS = {   # nombre en la API -> (id, nombre en la app), en el orden en que se enseñan
    "Feed wheat": ("trigo-pienso", "Trigo pienso"),
    "Milling wheat": ("trigo-panificable", "Trigo panificable"),
    "Feed barley": ("cebada-pienso", "Cebada pienso"),
    "Malting barley": ("cebada-malta", "Cebada de malta"),
    "Feed maize": ("maiz", "Maíz"),
    "Durum wheat": ("trigo-duro", "Trigo duro"),
}
FASES = [  # fase comercial (stage) -> texto corto
    (r"silo|storage|warehouse", "salida de almacén"),
    (r"rendu port|port", "puesto en puerto"),
    (r"free on board|fob", "FOB, cargado en barco"),
    (r"farm gate", "en la explotación"),
    (r"departure from farm", "salida de la explotación"),
    (r"first customer", "entregado al comprador"),
]
PAISES = {"AT": "Austria", "BE": "Bélgica", "BG": "Bulgaria", "CY": "Chipre", "CZ": "Chequia", "DE": "Alemania",
          "DK": "Dinamarca", "EE": "Estonia", "ES": "España", "FI": "Finlandia", "FR": "Francia", "GR": "Grecia",
          "EL": "Grecia", "HR": "Croacia", "HU": "Hungría", "IE": "Irlanda", "IT": "Italia", "LT": "Lituania",
          "LU": "Luxemburgo", "LV": "Letonia", "MT": "Malta", "NL": "Países Bajos", "PL": "Polonia", "PT": "Portugal",
          "RO": "Rumanía", "SE": "Suecia", "SI": "Eslovenia", "SK": "Eslovaquia"}
PLAZAS = {"Leon": "León", "Lerida": "Lleida", "Avila": "Ávila", "Caceres": "Cáceres", "Cordoba": "Córdoba",
          "Jaen": "Jaén", "Malaga": "Málaga", "Almeria": "Almería", "Cadiz": "Cádiz"}
PLAZAS_CYL = {"Ávila", "Burgos", "León", "Palencia", "Salamanca", "Segovia", "Soria", "Valladolid", "Zamora"}


def _norm(s: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "").lower()) if unicodedata.category(c) != "Mn")


def fase(stage: str) -> str:
    s = _norm(stage)
    for patron, texto in FASES:
        if re.search(patron, s):
            return texto
    return ""


def precio(v) -> float | None:
    """«€296,22», «€1.234,50» o 296.22 -> 296.22"""
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^\d,.\-]", "", str(v or ""))
    if not s:
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        x = float(s)
    except ValueError:
        return None
    return x if 10 <= x <= 2000 else None          # €/t de cereal: fuera de esto es un error de la fuente


def _fecha(dmy: str) -> str | None:
    try:
        return datetime.strptime(str(dmy), "%d/%m/%Y").date().isoformat()
    except ValueError:
        return None


# ---------------------------------------------------------------- Comisión Europea
def resumir_ue(filas: list[dict]) -> dict | None:
    """Filas de la API -> por producto: plazas de España (con la semana anterior) y media de cada país de la UE."""
    datos = []
    for f in filas:
        if not isinstance(f, dict) or f.get("productName") not in PRODUCTOS or str(f.get("unit", "")).upper() != "TONNES":
            continue
        p, ini, fin = precio(f.get("price")), _fecha(f.get("beginDate")), _fecha(f.get("endDate"))
        pais = str(f.get("memberStateCode", "")).upper()
        if p is None or not ini or not fin or pais not in PAISES:
            continue
        plaza = str(f.get("marketName", "")).strip()[:40]
        datos.append({"prod": f["productName"], "pais": pais, "plaza": PLAZAS.get(plaza, plaza), "ini": ini, "fin": fin,
                      "precio": p, "fase": fase(f.get("stageName", ""))})
    if not datos:
        return None
    ultima = max(d["fin"] for d in datos if d["pais"] == "ES") if any(d["pais"] == "ES" for d in datos) else max(d["fin"] for d in datos)
    anterior = (date.fromisoformat(ultima) - timedelta(days=7)).isoformat()
    productos = []
    for nombre_api, (pid, nombre) in PRODUCTOS.items():
        del_prod = [d for d in datos if d["prod"] == nombre_api]
        if not del_prod:
            continue
        # España, plaza a plaza (si una plaza da dos fases, cada una es una fila)
        espana = []
        for d in sorted((d for d in del_prod if d["pais"] == "ES" and d["fin"] == ultima), key=lambda d: -d["precio"]):
            ant = next((a["precio"] for a in del_prod if a["pais"] == "ES" and a["plaza"] == d["plaza"]
                        and a["fase"] == d["fase"] and a["fin"] == anterior), None)
            espana.append({"plaza": d["plaza"], "cyl": d["plaza"] in PLAZAS_CYL, "precio": round(d["precio"], 2),
                           "ant": round(ant, 2) if ant is not None else None, "fase": d["fase"]})
        # Cada país: media de sus plazas en su última semana publicada (no más vieja de 3 semanas)
        paises = []
        for cod in sorted({d["pais"] for d in del_prod}):
            suyos = [d for d in del_prod if d["pais"] == cod and d["fin"] <= ultima]
            if not suyos:
                continue
            sem = max(d["fin"] for d in suyos)
            if (date.fromisoformat(ultima) - date.fromisoformat(sem)).days > 21:
                continue
            act = [d for d in suyos if d["fin"] == sem]
            sem_ant = (date.fromisoformat(sem) - timedelta(days=7)).isoformat()
            plazas_act = {(d["plaza"], d["fase"]) for d in act}
            prev = [d for d in suyos if d["fin"] == sem_ant and (d["plaza"], d["fase"]) in plazas_act]
            fases = sorted({d["fase"] for d in act if d["fase"]})
            media = sum(d["precio"] for d in act) / len(act)
            # la variación solo con las mismas plazas en las dos semanas, para no confundir un cambio de plazas con un cambio de precio
            comunes = {(d["plaza"], d["fase"]) for d in prev}
            if comunes:
                m_act = sum(d["precio"] for d in act if (d["plaza"], d["fase"]) in comunes) / len(comunes)
                m_ant = sum(d["precio"] for d in prev) / len(prev)
                dif = round(m_act - m_ant, 2)
            else:
                dif = None
            paises.append({"pais": PAISES[cod], "cod": cod, "precio": round(media, 2), "dif": dif, "plazas": len(act),
                           "fases": fases, "semana": sem})
        paises.sort(key=lambda x: -x["precio"])
        productos.append({"id": pid, "nombre": nombre, "espana": espana, "paises": paises})
    ini_ultima = min(d["ini"] for d in datos if d["fin"] == ultima)
    return {"semana": {"ini": ini_ultima, "fin": ultima}, "productos": productos,
            "fuente": "Comisión Europea, Agri-food Data Portal (precios que notifica cada Estado; los de España, el Ministerio de Agricultura)",
            "url": WEB_UE}


def bajar_ue(hoy: date) -> list[dict]:
    import requests
    desde = (hoy - timedelta(days=42)).strftime("%d/%m/%Y")
    hasta = hoy.strftime("%d/%m/%Y")
    ultimo = None
    for intento in range(6):
        ua = AGENTES[intento % len(AGENTES)]
        try:
            r = requests.get(API_UE, params={"beginDate": desde, "endDate": hasta},
                             headers={"User-Agent": ua, "Accept": "application/json"}, timeout=90)
            if r.status_code == 200:
                j = r.json()
                if isinstance(j, list):
                    return j
                ultimo = f"respuesta no es una lista: {str(j)[:120]}"
            else:
                ultimo = f"HTTP {r.status_code}"
        except (requests.RequestException, ValueError) as e:
            ultimo = str(e)[:160]
        time.sleep(5 + 10 * intento)
    raise RuntimeError(f"API de la Comisión sin respuesta válida: {ultimo}")


# ---------------------------------------------------------------- USDA WASDE
CULTIVOS = {"Wheat": ("trigo", "Trigo"), "Corn": ("maiz", "Maíz"), "Soybean": ("soja", "Soja")}
ZONAS = {"World": "Mundo", "United States": "Estados Unidos", "European Union": "Unión Europea", "Russia": "Rusia",
         "Ukraine": "Ucrania", "Argentina": "Argentina", "Brazil": "Brasil", "China": "China", "Australia": "Australia",
         "Canada": "Canadá"}
MESES_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
_NUM = r"(-?\d+(?:\.\d+)?)"


def leer_wasde(txt: str) -> dict | None:
    """Del texto del WASDE: para trigo, maíz y soja, producción, exportaciones y existencias finales de la campaña
    proyectada (mes anterior y este mes) en el mundo y en las zonas de ZONAS, y la campaña anterior del mundo."""
    m = re.search(r"WASDE\s*-\s*(\d+)\s*-\s*\d+\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})", txt)
    if not m:
        return None
    numero, mes_nombre, anio = int(m.group(1)), m.group(2), int(m.group(3))
    mes = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
           "November", "December"].index(mes_nombre) + 1
    cultivos: dict[str, dict] = {}
    titulo = None
    campana = None
    zona = None
    fila7 = re.compile(r"^\s*(?:(" + "|".join(MESES_EN) + r")\s+)?" + r"\s+".join([_NUM] * 7) + r"\s*$")
    for linea in txt.splitlines():
        t = re.search(r"World (Wheat|Corn|Soybean) Supply and Use", linea)
        if t:
            titulo = t.group(1)
            zona = None
            continue
        if re.search(r"World .* Supply and Use|U\.S\. .* Supply and Use", linea):
            titulo = None                       # otra tabla (cereales secundarios, arroz…): no interesa
            continue
        if titulo is None:
            continue
        c = re.match(r"^\s+(\d{4}/\d{2})\s*(Est\.|Proj\.)?\s*$", linea)
        if c:
            campana = (c.group(1), (c.group(2) or "").rstrip("."))
            zona = None
            continue
        if campana is None:
            continue
        nombre = re.match(r"^\s{0,6}([A-Z][A-Za-z. ]+?)(?:\s+\d+/)?(?=\s{2,}|\s*$)", linea)
        resto = linea[nombre.end():] if nombre else ""
        if nombre and nombre.group(1).strip() in ZONAS:
            zona = nombre.group(1).strip()
            nums = re.findall(_NUM, resto)
            if len(nums) == 7:                   # fila con datos en la misma línea (campaña sin desglose por meses)
                _guardar(cultivos, titulo, campana, zona, "", [float(x) for x in nums])
            continue
        elif nombre:
            zona = None
            continue
        f = fila7.match(linea)
        if f and zona and f.group(1):
            _guardar(cultivos, titulo, campana, zona, f.group(1), [float(x) for x in f.groups()[1:]])
    if not cultivos:
        return None
    mmaa = f"{mes:02d}{anio % 100:02d}"
    salida = {"numero": numero, "mes": f"{anio}-{mes:02d}", "url": WASDE_PDF.format(mmaa=mmaa), "web": WASDE_WEB,
              "cultivos": []}
    for titulo_en, (cid, nombre) in CULTIVOS.items():
        datos = cultivos.get(titulo_en)
        if not datos:
            continue
        proy = [k for k in datos if k[1] == "Proj"]
        if not proy:
            continue
        camp = max(proy)
        est = [k for k in datos if k[1] == "Est" and k[0] < camp[0]]
        filas = []
        for zona_en, zona_es in ZONAS.items():
            meses = datos[camp].get(zona_en)
            if not meses:
                continue
            claves = [k for k in meses if k]           # meses («Oct», «Nov») en orden de aparición
            act = meses[claves[-1]] if claves else meses.get("")
            ant = meses[claves[-2]] if len(claves) >= 2 else None
            filas.append({"zona": zona_es, "prod": act[1], "prod_ant": ant[1] if ant else None,
                          "export": act[5], "stocks": act[6], "stocks_ant": ant[6] if ant else None})
        anterior = None
        if est:
            mundo = datos[max(est)].get("World")
            if mundo:
                v = list(mundo.values())[-1]
                anterior = {"campana": max(est)[0], "prod": v[1], "stocks": v[6]}
        salida["cultivos"].append({"id": cid, "nombre": nombre, "campana": camp[0], "filas": filas, "anterior": anterior})
    return salida if salida["cultivos"] else None


def _guardar(cultivos, titulo, campana, zona, mes, valores):
    cultivos.setdefault(titulo, {}).setdefault(campana, {}).setdefault(zona, {})[mes] = valores


def bajar_wasde(hoy: date) -> str:
    import requests
    d = hoy.replace(day=1)
    for _ in range(3):                      # este mes y, si aún no ha salido, los dos anteriores
        mmaa = f"{d.month:02d}{d.year % 100:02d}"
        r = requests.get(WASDE_TXT.format(mmaa=mmaa), headers={"User-Agent": AGENTES[1]}, timeout=90)
        if r.status_code == 200 and "WASDE" in r.text[:5000]:
            return r.text
        d = (d - timedelta(days=1)).replace(day=1)
    raise RuntimeError("No se encuentra el WASDE de este mes ni de los dos anteriores")


# ---------------------------------------------------------------- principal
def actualizar(hoy: date | None = None, muestra: bool = False) -> dict:
    hoy = hoy or date.today()
    previo = json.loads(SALIDA.read_text(encoding="utf-8")) if SALIDA.is_file() else {}
    salida = {"generado": hoy.isoformat(), "europa": previo.get("europa"), "wasde": previo.get("wasde"), "avisos": []}
    try:
        ue = resumir_ue(bajar_ue(hoy))
        if ue:
            salida["europa"] = ue
        else:
            salida["avisos"].append("Comisión Europea: sin precios en la respuesta")
    except Exception as e:  # noqa: BLE001 — una fuente caída no debe tumbar la otra
        salida["avisos"].append(f"Comisión Europea: {e}"[:200])
    try:
        w = leer_wasde(bajar_wasde(hoy))
        if w:
            salida["wasde"] = w
        else:
            salida["avisos"].append("WASDE: formato no reconocido")
    except Exception as e:  # noqa: BLE001
        salida["avisos"].append(f"WASDE: {e}"[:200])
    print("[mundo]", "europa:", (salida["europa"] or {}).get("semana"), "| wasde:", (salida["wasde"] or {}).get("mes"),
          "| avisos:", salida["avisos"])
    sin_cambios = salida["europa"] == previo.get("europa") and salida["wasde"] == previo.get("wasde")
    if sin_cambios:
        print("[mundo] sin datos nuevos: no se toca data/mundo.json")
    if not muestra and not sin_cambios and (salida["europa"] or salida["wasde"]):
        SALIDA.write_text(json.dumps(salida, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return salida


if __name__ == "__main__":
    r = actualizar(muestra="--muestra" in sys.argv)
    if "--muestra" in sys.argv:
        print(json.dumps(r, ensure_ascii=False, indent=1)[:6000])
