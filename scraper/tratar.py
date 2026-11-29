"""Aviso diario por Telegram de las buenas horas para tratar MAÑANA en el municipio de cada persona apuntada
(«avísame para tratar en Peñafiel» → api/telegram.js lo guarda en Upstash, hash «tratar:chats»).

Mismo criterio que la web (tiempo.js, límites por defecto): viento, rachas, lluvia ahora y en las 4 h siguientes,
temperatura, humedad y delta T. Previsión horaria de Open-Meteo (CC BY 4.0), gratuita y sin clave.

  python scraper/tratar.py [--enviar] [--probar LAT,LON,NOMBRE]
     sin --enviar: solo muestra los mensajes;  --probar: un municipio de prueba que se manda a TELEGRAM_ADMIN_CHAT
"""
from __future__ import annotations

import json
import math
import os
import sys
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

WEB = "https://lonjas-cyl-khaki.vercel.app/"
U = {"viento": 15, "rachas": 25, "tmin": 5, "tmax": 25, "hmin": 50, "horas_sin_lluvia": 4}   # = UMBRALES_DEF de tiempo.js
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def delta_t(t: float, hr: float) -> float | None:
    """Temperatura menos temperatura de bulbo húmedo (Stull, 2011), como en tiempo.js."""
    if t is None or hr is None or hr <= 0:
        return None
    tw = (t * math.atan(0.151977 * math.sqrt(hr + 8.313659)) + math.atan(t + hr) - math.atan(hr - 1.676331)
          + 0.00391838 * hr ** 1.5 * math.atan(0.023101 * hr) - 4.686035)
    return max(0.0, t - tw)


def calificar(H: dict) -> list[dict]:
    """Nota de cada hora (buena / regular / mala) y sus motivos: misma lógica que calificarHoras() de tiempo.js."""
    n, horas = len(H["time"]), []
    g = lambda k, i, d=0: (H.get(k) or [d] * n)[i] if (H.get(k) or [None] * n)[i] is not None else d
    for i in range(n):
        hora = int(H["time"][i][11:13])
        x = {"t": H["time"][i], "dia": H["time"][i][:10], "hora": hora, "luz": g("is_day", i, 0) == 1 or 7 <= hora <= 19,
             "temp": g("temperature_2m", i), "hum": g("relative_humidity_2m", i), "lluvia": g("precipitation", i),
             "prob": g("precipitation_probability", i), "viento": g("wind_speed_10m", i), "rachas": g("wind_gusts_10m", i)}
        sig = sum(g("precipitation", k) for k in range(i + 1, min(n, i + 1 + U["horas_sin_lluvia"])))
        prob_sig = max([g("precipitation_probability", k) for k in range(i + 1, min(n, i + 1 + U["horas_sin_lluvia"]))] or [0])
        malos, regulares = [], []
        if x["viento"] > U["viento"] + 5 or x["rachas"] > U["rachas"] + 10:
            malos.append("viento")
        elif x["viento"] > U["viento"] or x["rachas"] > U["rachas"]:
            regulares.append("viento")
        elif x["viento"] < 2:
            regulares.append("calma (posible inversión térmica)")
        if x["lluvia"] > 0.1:
            malos.append("lluvia")
        elif sig > 0.5 or prob_sig >= 60:
            malos.append("lluvia")
        elif prob_sig >= 30 or x["prob"] >= 30:
            regulares.append("lluvia")
        if x["temp"] < U["tmin"] or x["temp"] > U["tmax"] + 3:
            malos.append("frío" if x["temp"] < U["tmin"] else "calor")
        elif x["temp"] > U["tmax"]:
            regulares.append("calor")
        elif x["temp"] < U["tmin"] + 2:
            regulares.append("frío")
        dt = delta_t(x["temp"], x["hum"])
        if dt is not None and dt > 10:
            malos.append("evaporación (delta T)")
        elif dt is not None and dt > 8:
            regulares.append("evaporación (delta T)")
        elif dt is not None and dt < 2 and x["viento"] < 4 and x["temp"] > 2:
            regulares.append("aire muy húmedo y en calma")
        if x["hum"] < U["hmin"] - 15:
            malos.append("aire seco")
        elif x["hum"] < U["hmin"]:
            regulares.append("aire seco")
        elif x["hum"] > 95:
            regulares.append("rocío (humedad muy alta)")
        x["nota"] = "mala" if malos else "regular" if regulares else "buena"
        x["motivos"] = malos or regulares
        horas.append(x)
    return horas


def ventanas(horas_dia: list[dict]) -> list[tuple[int, int]]:
    """Tramos seguidos de horas buenas de luz, de más largo a más corto (como ventanas() de tiempo.js)."""
    out, ini = [], None
    for h in horas_dia:
        if h["luz"] and h["nota"] == "buena":
            ini = h["hora"] if ini is None else ini
        elif ini is not None:
            out.append((ini, h["hora"]))
            ini = None
    if ini is not None:
        out.append((ini, horas_dia[-1]["hora"] + 1))
    return sorted(out, key=lambda v: v[0] - v[1])


def mensaje(lugar: dict, horas: list[dict], dia: date) -> str:
    del_dia = [h for h in horas if h["dia"] == dia.isoformat() and 6 <= h["hora"] <= 21]
    cuando = f"{DIAS[dia.weekday()]} {dia.day} de {MESES[dia.month - 1]}"
    cab = f"🌱 <b>Mañana, {cuando}, en {escape(lugar['n'])}</b>"
    v = ventanas(del_dia)
    if v:
        txt = f"✅ Buenas horas para tratar: <b>de {v[0][0]} a {v[0][1]} h</b>" + (f" · también de {v[1][0]} a {v[1][1]} h" if len(v) > 1 else "")
    else:
        motivos: dict[str, int] = {}
        for h in del_dia:
            if h["luz"]:
                for m in h["motivos"]:
                    motivos[m] = motivos.get(m, 0) + 1
        top = [m for m, _ in sorted(motivos.items(), key=lambda kv: -kv[1])[:2]]
        txt = "❌ Sin buenas horas para tratar" + (f" (sobre todo por {' y '.join(top)})." if top else ".")
    return "\n".join([cab, txt, "",
                      "Orientativo: viento, rachas, lluvia, temperatura, humedad y delta T. Manda siempre la etiqueta del producto.",
                      f"Hora a hora: {WEB}#tiempo · Previsión: Open-Meteo (CC BY 4.0).", "Para dejar de recibirlo: baja tratar"])


def prevision(lat: float, lon: float) -> dict:
    import requests
    r = requests.get("https://api.open-meteo.com/v1/forecast", timeout=30, params={
        "latitude": lat, "longitude": lon, "timezone": "Europe/Madrid", "forecast_days": 3, "wind_speed_unit": "kmh",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,is_day"})
    r.raise_for_status()
    return r.json()["hourly"]


def enviar(texto: str, chat: str) -> int:
    import requests
    r = requests.post(f"https://api.telegram.org/bot{os.environ['TELEGRAM_TOKEN']}/sendMessage",
                      data={"chat_id": chat, "text": texto, "parse_mode": "HTML", "disable_web_page_preview": "true"}, timeout=30)
    if not r.ok and r.status_code not in (400, 403):
        raise RuntimeError(f"Telegram respondió {r.status_code}: {r.text[:200]}")
    return r.status_code


if __name__ == "__main__":
    args = sys.argv[1:]
    manana = (datetime.utcnow() + timedelta(hours=1)).date() + timedelta(days=1)       # mañana en Madrid (invierno)
    if "--probar" in args:
        lat, lon, nombre = args[args.index("--probar") + 1].split(",", 2)
        destinos = {os.environ.get("TELEGRAM_ADMIN_CHAT", ""): {"n": nombre, "p": "", "lat": float(lat), "lon": float(lon)}}
        r = None
    else:
        import ordenes
        r = ordenes.conectar()
        if r is None:
            sys.exit("[tratar] Sin almacén (Upstash).")
        plano = r("HGETALL", "tratar:chats") or []
        destinos = {}
        for i in range(0, len(plano) - 1, 2):
            try:
                d = json.loads(plano[i + 1])
                if str(plano[i]).lstrip("-").isdigit() and all(k in d for k in ("n", "lat", "lon")):
                    destinos[plano[i]] = d
            except ValueError:
                continue
    print(f"[tratar] {len(destinos)} persona(s) apuntada(s); mañana es {manana}.")
    cache: dict[tuple, list] = {}
    for chat, lugar in destinos.items():
        k = (round(lugar["lat"], 2), round(lugar["lon"], 2))
        if k not in cache:
            try:
                cache[k] = calificar(prevision(*k))
            except Exception as e:                                   # noqa: BLE001 — un municipio sin previsión no para los demás
                print(f"[tratar] Sin previsión para {lugar['n']}: {e}")
                cache[k] = []
        if not cache[k]:
            continue
        t = mensaje(lugar, cache[k], manana)
        print("—" * 30 + "\n" + t)
        if "--enviar" in args or "--probar" in args:
            if not chat or not os.environ.get("TELEGRAM_TOKEN"):
                sys.exit("Falta TELEGRAM_TOKEN o TELEGRAM_ADMIN_CHAT")
            if enviar(("🧪 <i>Prueba</i>\n\n" if "--probar" in args else "") + t, chat) == 403 and r is not None:
                r("HDEL", "tratar:chats", chat)                       # bloqueó el robot: se le quita
