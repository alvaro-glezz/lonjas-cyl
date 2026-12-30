"""Fábrica de historias 3D (30 dic 2026 – 10 ene 2027): 2 historias al día con personajes, cada una en un mundo distinto.

- 18:47 (franja «tarde»): una historia de RIEGO (lo que hace el simulador; sin cifras inventadas).
- 21:00 (franja «diario»): una historia con PRECIOS DE VERDAD (los datos de la app en el momento de publicar).
Cada día usa dos mundos y dos parejas distintas; en los 12 días ninguna combinación de mundo, pareja y guion se repite.
Los personajes y las historias son inventados y lo dicen; los precios, no.
"""
from __future__ import annotations

import copy
import sys
from datetime import date, timedelta
from math import atan2, cos, hypot, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

INICIO, FIN = date(2026, 12, 30), date(2027, 1, 10)
DUR = 24.0

# ------------------------------------------------------------------ personajes (inventados)
POOL = [
    {"nombre": "Julián", "sombrero": "gorra", "colorSombrero": 0x2f5a8a, "camisa": 0x8a6a4a, "chaqueta": 0x4a5a3a, "pantalon": 0x3a3a36, "pelo": 0x3a2a1e, "bigote": True, "piel": 0xc8936e},
    {"nombre": "Carmen", "peinado": "moño", "pelo": 0x4a2e1e, "camisa": 0x7a3a4a, "chaqueta": 0x3a4a5a, "bufanda": 0xd9c27a, "pantalon": 0x2e2e36, "altura": 0.95, "piel": 0xe0b090},
    {"nombre": "Paco", "edad": "mayor", "sombrero": "boina", "colorSombrero": 0x24242a, "camisa": 0x6a7a8a, "chaleco": 0x5a4a3a, "pantalon": 0x4a4436, "pelo": 0xb0aca4, "bigote": True, "piel": 0xc48d68},
    {"nombre": "Marta", "peinado": "coleta", "pelo": 0x2a1a12, "sombrero": "gorro", "colorSombrero": 0xb0423a, "chaqueta": 0x2f5a4a, "camisa": 0x9a9a9a, "pantalon": 0x2e3a4c, "altura": 0.96, "piel": 0xdcae8f},
    {"nombre": "Ángel", "sombrero": "gorra", "colorSombrero": 0xc08a2a, "camisa": 0x3a6a5a, "remangado": True, "pantalon": 0x40362e, "barba": True, "pelo": 0x24180f, "piel": 0xc9926f, "ancho": 1.08},
    {"nombre": "Inés", "edad": "mayor", "sombrero": "panuelo", "colorSombrero": 0x3a4a6a, "camisa": 0x6a4a5a, "chaqueta": 0x5a5048, "peinado": "largo", "pelo": 0xc0bcb4, "altura": 0.92, "piel": 0xd8a684},
    {"nombre": "Rubén", "camisa": 0xd07a2a, "chaqueta": 0x24303a, "pantalon": 0x2a3242, "pelo": 0x1a120c, "sombrero": "gorro", "colorSombrero": 0x2a2a2a, "altura": 1.04, "piel": 0xe2b594},
    {"nombre": "Pilar", "peinado": "largo", "pelo": 0x6b4a32, "camisa": 0x4a7a9a, "chaqueta": 0x8a5a3a, "bufanda": 0x3a6a4a, "pantalon": 0x3a3a3a, "altura": 0.94, "piel": 0xdcae8f},
    {"nombre": "Eusebio", "edad": "mayor", "sombrero": "boina", "colorSombrero": 0x3a3328, "camisa": 0x9a4a3a, "chaqueta": 0x3a3a32, "bufanda": 0x8a2a2a, "pantalon": 0x3b3b36, "pelo": 0x9a968e, "peinado": "calvo", "piel": 0xc48f6a},
    {"nombre": "Nuria", "peinado": "coleta", "pelo": 0x8a5a2a, "sombrero": "gorra", "colorSombrero": 0x2f6b3a, "camisa": 0xe0c060, "chaqueta": 0x2a4a6a, "pantalon": 0x2e3a52, "altura": 0.97, "piel": 0xe6bc9c},
    {"nombre": "Fermín", "sombrero": "paja", "camisa": 0xb8b0a0, "chaleco": 0x6a5a3a, "pantalon": 0x4a4232, "pelo": 0x2a2018, "bigote": True, "piel": 0xc08a64, "ancho": 1.05},
    {"nombre": "Sara", "peinado": "moño", "pelo": 0x1e1410, "camisa": 0x5a8a5a, "chaqueta": 0x6a3a5a, "pantalon": 0x2a2a30, "altura": 0.95, "piel": 0xc99a76},
    {"nombre": "Lorenzo", "edad": "mayor", "sombrero": "gorra", "colorSombrero": 0x5a4a32, "camisa": 0x5a6a4a, "chaqueta": 0x4a3a2a, "pantalon": 0x3a3a34, "pelo": 0xaaa69e, "barba": True, "piel": 0xc8936e},
    {"nombre": "Alba", "peinado": "largo", "pelo": 0x3a2416, "sombrero": "gorro", "colorSombrero": 0xd9c27a, "chaqueta": 0x9a3a3a, "camisa": 0xe8e2d2, "pantalon": 0x2e3a4c, "altura": 0.93, "piel": 0xe2b594},
]
COLORES_NOMBRE = ["#2f6b9a", "#9a4a3a", "#2f6b3a", "#b5762c", "#7a4a6a", "#4f5f7f", "#8a6a1a"]

# ------------------------------------------------------------------ mundos: relieve, riego, construcciones, hora y dónde se ponen los dos
MUNDOS = {
    "vega-niebla": {"mundo": {"tipo": "vega", "hora": "niebla", "semilla": 41, "rio": {"z": -80, "curva": 10}, "nieblaCerca": 40, "nieblaLejos": 220,
                              "pivots": [{"x": 10, "z": 50, "r": 48, "riega": False, "vel": 0.0, "angulo": 0.6, "colorCirculo": 0x8a8a5a}],
                              "zonas": [{"x": 10, "z": 50, "r": 54, "cultivo": "rastrojo"}], "caminos": [[-380, -18, 380, -14]],
                              "pueblos": [{"x": -120, "z": 140, "r": 30, "n": 26}], "llanos": [{"x": 0, "z": 0, "r": 70, "h": 0.3}]},
                    "A": (3.0, -14.0, 0.4), "vista": {"desde": [-40, 18, -60], "hasta": [-8, 6, -34], "mira": [10, 2, 40], "miraHasta": [3, 1.6, -14]}},
    "paramo-nieve": {"mundo": {"tipo": "paramo", "hora": "invierno", "semilla": 52, "nieve": 0.85, "copos": {"x": 0, "z": 0, "n": 2600},
                               "cultivos": ["barbecho", "cebada", "rastrojo", "arado"], "pozos": [{"x": -6, "z": 6, "giro": 0.4, "pared": 0xe4dccb}],
                               "arboles": [{"tipo": "encina", "x": 40, "z": 40, "n": 9, "r": 28}], "pueblos": [{"x": 150, "z": 220, "r": 30, "n": 24}],
                               "vehiculos": [{"tipo": "tractor", "x": 8, "z": 9, "giro": 2.2, "color": 0x2e6d3a}], "caminos": [[-300, -10, 300, -6]],
                               "llanos": [{"x": 0, "z": 0, "r": 50, "h": 0}]},
                     "A": (1.0, -4.0, 0.2), "vista": {"desde": [30, 14, -40], "hasta": [12, 5, -22], "mira": [-6, 2, 10], "miraHasta": [1, 1.6, -4]}},
    "nave-sol": {"mundo": {"tipo": "huerta", "hora": "invierno", "semilla": 63, "cultivos": ["rastrojo", "arado", "barbecho", "cebada"],
                           "naves": [{"x": 0, "z": 22, "w": 20, "d": 14, "h": 6.5, "grano": True}], "silos": [{"x": 16, "z": 24, "h": 15}, {"x": 21.5, "z": 24, "h": 15}],
                           "vehiculos": [{"tipo": "camion", "x": -12, "z": 6, "giro": 0.25}], "balas": [{"x": -14, "z": 30, "n": 12}],
                           "caminos": [[-300, -2, 300, 2]], "pueblos": [{"x": 120, "z": 160, "r": 30, "n": 28}], "llanos": [{"x": 0, "z": 10, "r": 50, "h": 0.2}]},
                 "A": (2.5, 4.0, 0.15), "vista": {"desde": [40, 22, -40], "hasta": [16, 8, -20], "mira": [0, 3, 22], "miraHasta": [2.5, 1.6, 4]}},
    "vega-pivot": {"mundo": {"tipo": "vega", "hora": "mediodia", "semilla": 4, "rio": {"z": -95, "curva": 12},
                             "pivots": [{"x": 0, "z": 42, "r": 50, "tramos": 5, "vel": 0.06, "angulo": 1.2}],
                             "maizales": [{"x0": -18, "x1": 20, "z0": -6, "z1": 14, "n": 3200, "alto": 2.3}],
                             "zonas": [{"x": 0, "z": 42, "r": 56, "cultivo": "maiz"}], "caminos": [[-380, -31, 380, -27]],
                             "vehiculos": [{"tipo": "pickup", "x": -12, "z": -32.5, "giro": 0.05}], "pueblos": [{"x": 150, "z": 190, "r": 34, "n": 30, "silo": True}],
                             "llanos": [{"x": 0, "z": 10, "r": 90, "h": 0.4}]},
                   "A": (2.5, -26.2, 0.15), "vista": {"desde": [70, 48, -95], "hasta": [26, 22, -62], "mira": [0, 2, 42], "miraHasta": [2, 2, -20]}},
    "paramo-atardecer": {"mundo": {"tipo": "paramo", "hora": "atardecer", "semilla": 9, "cultivos": ["rastrojo", "seco", "barbecho", "girasol", "cebada"],
                                   "zonas": [{"x0": -70, "x1": -8, "z0": 4, "z1": 70, "cultivo": "remolacha"}], "coberturas": [{"x0": -64, "x1": -14, "z0": 10, "z1": 64, "marco": 12}],
                                   "pozos": [{"x": 0, "z": 0, "giro": 0.2, "poste": True}], "arboles": [{"tipo": "encina", "x": 40, "z": 30, "n": 9, "r": 30}],
                                   "pueblos": [{"x": -170, "z": 210, "r": 30, "n": 24}], "caminos": [[-300, -18, 300, -14]],
                                   "llanos": [{"x": 0, "z": 0, "r": 40, "h": 0}, {"x": -38, "z": 36, "r": 45, "h": 0}]},
                         "A": (3.0, -6.0, -0.5), "vista": {"desde": [-30, 1.8, 2], "hasta": [-18, 9, -24], "mira": [-40, 1.5, 40], "miraHasta": [3, 1.6, -6]}},
    "huerta-primavera": {"mundo": {"tipo": "huerta", "hora": "primavera", "semilla": 21, "cultivos": ["huerta", "verde", "alfalfa", "arado", "cebada"], "parcela": [22, 16],
                                   "zonas": [{"x0": -14, "x1": 14, "z0": -6, "z1": 16, "cultivo": "arado"}],
                                   "goteos": [{"x0": -10, "x1": 10, "z0": -3, "z1": 6, "entre": 1.2, "paso": 0.7, "estacas": True, "tam": 0.34, "alto": 1.3}],
                                   "balsas": [{"x": 18, "z": 4, "w": 6, "d": 5}], "pueblos": [{"x": 34, "z": 52, "r": 26, "n": 28}],
                                   "arboles": [{"tipo": "frutal", "x": -26, "z": 6, "n": 8, "r": 9}], "caminos": [[-200, -9, 200, -10]], "llanos": [{"x": 0, "z": 4, "r": 30, "h": 0.2}]},
                         "A": (-3.0, -6.6, 0.3), "vista": {"desde": [-2.5, 1.4, -4.5], "hasta": [-4, 2.2, -8.5], "mira": [1, 0.2, 2], "miraHasta": [-3, 1.4, -6.6]}},
    "ladera-tormenta": {"mundo": {"tipo": "ladera", "hora": "tormenta", "semilla": 33, "cultivos": ["arado", "rastrojo", "barbecho", "verde"], "parcela": [60, 40], "giroParcelas": 0.04,
                                  "zonas": [{"x0": -40, "x1": 30, "z0": -50, "z1": 50, "cultivo": "arado"}], "lluvia": {"x": 6, "z": 0, "ancho": 90, "n": 5000},
                                  "regueros": [{"puntos": [[-8, -48], [-6, -30], [-10, -12], [-6, 6], [-9, 24], [-7, 44]], "t0": 2, "t1": 12, "ancho": 0.55},
                                               {"puntos": [[4, -46], [6, -26], [2, -8], [5, 10], [3, 30]], "t0": 4, "t1": 14, "ancho": 0.4}],
                                  "arboles": [{"tipo": "pino", "x": 60, "z": -40, "n": 14, "r": 26}], "vehiculos": [{"tipo": "pickup", "x": 24, "z": 14, "giro": 1.2, "color": 0x5a6a7a}],
                                  "pueblos": [{"x": -120, "z": 230, "r": 30, "n": 22}], "caminos": [[22, -200, 26, 200]], "nubes": [], "nieblaCerca": 70, "nieblaLejos": 330},
                        "A": (14.6, 6.6, -1.5), "vista": {"desde": [-2, 26, -70], "hasta": [6, 14, -44], "mira": [-6, 0, 10], "miraHasta": [14.6, 1.5, 6.6]}},
    "pueblo-invierno": {"mundo": {"tipo": "huerta", "hora": "invierno", "semilla": 74, "nieve": 0.35, "cultivos": ["arado", "barbecho", "rastrojo"],
                                  "pueblos": [{"x": 0, "z": 30, "r": 24, "n": 34}], "arboles": [{"tipo": "chopo", "x": -30, "z": 0, "n": 8, "r": 8}],
                                  "vehiculos": [{"tipo": "tractor", "x": 9, "z": 2, "giro": -0.4, "color": 0x8a2a22}], "caminos": [[-300, -3, 300, -2], [0, -300, 0, 300]],
                                  "llanos": [{"x": 0, "z": 10, "r": 60, "h": 0}]},
                        "A": (2.2, -2.0, 0.6), "vista": {"desde": [-20, 30, -50], "hasta": [-6, 8, -22], "mira": [0, 4, 30], "miraHasta": [2.2, 1.6, -2]}},
    "rastrojo-tarde": {"mundo": {"tipo": "paramo", "hora": "atardecer", "semilla": 85, "cultivos": ["rastrojo", "cebada", "rastrojo", "seco"],
                                 "balas": [{"x": 12, "z": 12, "n": 16}, {"x": -30, "z": 40, "n": 8}], "vehiculos": [{"tipo": "camion", "x": -10, "z": 4, "giro": 0.5, "color": 0x2a5a8a}],
                                 "arboles": [{"tipo": "encina", "x": -50, "z": 60, "n": 6, "r": 20}], "pueblos": [{"x": 180, "z": 160, "r": 28, "n": 22}],
                                 "caminos": [[-300, -6, 300, -2]], "llanos": [{"x": 0, "z": 0, "r": 50, "h": 0}]},
                       "A": (1.5, -1.5, 0.3), "vista": {"desde": [24, 3, -30], "hasta": [12, 6, -18], "mira": [-10, 2, 6], "miraHasta": [1.5, 1.6, -1.5]}},
    "regadio-escarcha": {"mundo": {"tipo": "vega", "hora": "invierno", "semilla": 96, "nieve": 0.22, "rio": {"z": 90, "curva": 14},
                                   "coberturas": [{"x0": -50, "x1": -8, "z0": 6, "z1": 50, "marco": 12, "riega": False}],
                                   "pivots": [{"x": 50, "z": 60, "r": 44, "riega": False, "vel": 0.0, "angulo": 2.4, "colorCirculo": 0x7a7a5a}],
                                   "balsas": [{"x": 12, "z": 14, "w": 10, "d": 7}], "pozos": [{"x": 4, "z": 8, "giro": -0.3}],
                                   "caminos": [[-300, -8, 300, -10]], "pueblos": [{"x": -140, "z": -140, "r": 26, "n": 20}], "llanos": [{"x": 0, "z": 0, "r": 60, "h": 0.2}]},
                         "A": (1.0, -3.0, 0.5), "vista": {"desde": [-30, 16, -36], "hasta": [-10, 5, -18], "mira": [20, 1, 30], "miraHasta": [1, 1.6, -3]}},
}


def _v(a, b, k):
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]


def escena(mundo: str, var: int) -> dict:
    """Coloca a A (que espera) y a B (que llega) y calcula los planos de cámara de esta variante."""
    ax, az, rot = MUNDOS[mundo]["A"]
    f, r = (sin(rot), cos(rot)), (cos(rot), -sin(rot))
    lado = 1 if var % 2 == 0 else -1
    bx, bz = ax + r[0] * 1.8 * lado + f[0] * 0.35, az + r[1] * 1.8 * lado + f[1] * 0.35
    sx, sz = ax + r[0] * 8 * lado - f[0] * 5, az + r[1] * 8 * lado - f[1] * 5
    mx, mz = (ax + bx) / 2, (az + bz) / 2
    ux, uz = (bx - ax) / 1.85, (bz - az) / 1.85
    nx, nz = -uz, ux
    if nx * f[0] + nz * f[1] > 0:                      # la cámara del plano a dos, por delante de ellos
        nx, nz = -nx, -nz
    d2 = 5.6 + (var % 3) * 0.6
    cx, cz = mx + nx * d2, mz + nz * d2
    v = MUNDOS[mundo]["vista"]
    alto_lateral = 2.0 + (var % 3) * 0.5
    planos = [
        {"t0": 0, "t1": 3.6, **v, "fov": 42},
        {"t0": 3.6, "t1": 7.4, "desde": [ax + f[0] * 7 - r[0] * 2.5 * lado, alto_lateral, az + f[1] * 7 - r[1] * 2.5 * lado],
         "hasta": [ax + f[0] * 5.5 - r[0] * 1.5 * lado, alto_lateral - 0.3, az + f[1] * 5.5 - r[1] * 1.5 * lado],
         "mira": [ax + r[0] * 2 * lado - f[0] * 1.5, 1.3, az + r[1] * 2 * lado - f[1] * 1.5], "miraHasta": [mx, 1.35, mz], "fov": 44},
        {"t0": 7.4, "t1": 9.8, "desde": {"de": "a", "off": [1.05 * lado, 1.74, -2.9]}, "mira": "@b", "fov": 30},
        {"t0": 9.8, "t1": 12.0, "desde": {"de": "b", "off": [-1.05 * lado, 1.7, -2.9]}, "mira": "@a", "fov": 30},
        {"t0": 12.0, "t1": 17.8, "desde": {"de": "a", "off": [0.45 * lado, 1.85, -1.1]}, "mira": {"de": "a", "off": [0.1, 1.3, 0.6]}, "fov": 44},
        {"t0": 17.8, "t1": 21.9, "desde": [cx, 1.7, cz], "hasta": [mx + nx * (d2 - 0.9), 1.8, mz + nz * (d2 - 0.9)], "mira": [mx, 1.25, mz], "fov": 38},
        {"t0": 21.9, "t1": DUR, "desde": [mx + nx * (d2 - 0.9), 1.8, mz + nz * (d2 - 0.9)], "hasta": [mx + nx * 18, 20, mz + nz * 18],
         "mira": [mx, 1.25, mz], "miraHasta": v["mira"], "fov": 42},
    ]
    return {"A": (ax, az, rot), "B0": (sx, sz), "B1": (bx, bz), "planos": planos}


def _personajes(i: int, esc: dict) -> list[dict]:
    a = copy.deepcopy(POOL[(i * 5) % len(POOL)])
    b = copy.deepcopy(POOL[(i * 5 + 3) % len(POOL)])
    ax, az, rot = esc["A"]
    a.update({"id": "a", "x": ax, "z": az, "rot": rot, "colorNombre": COLORES_NOMBRE[i % 7]})
    b.update({"id": "b", "x": esc["B0"][0], "z": esc["B0"][1], "rot": atan2(esc["B1"][0] - esc["B0"][0], esc["B1"][1] - esc["B0"][1]),
              "colorNombre": COLORES_NOMBRE[(i + 3) % 7]})
    return [a, b]


def _acciones(esc: dict, gestos: dict | None = None) -> list[dict]:
    g = {"b1": "brazos", "a2": "rasca", "ens": "enseña", "a3": "asiente", "b4": "señala"} | (gestos or {})
    bx, bz = esc["B1"]
    return [
        {"quien": "b", "t0": 3.4, "t1": 7.2, "anda": [_v(esc["B0"], esc["B1"], 0.55), [bx, bz]]},
        {"quien": "a", "t0": 6.6, "mira": "b"}, {"quien": "b", "t0": 7.2, "mira": "a"},
        {"quien": "b", "t0": 7.5, "t1": 9.7, "gesto": g["b1"]},
        {"quien": "a", "t0": 9.9, "t1": 11.8, "gesto": g["a2"]},
        {"quien": "b", "t0": 12.0, "t1": 17.8, "gesto": g["ens"]},
        {"quien": "a", "t0": 12.2, "t1": 17.8, "gesto": "movil"},
        {"quien": "a", "t0": 17.9, "t1": 19.8, "gesto": g["a3"]},
        {"quien": "b", "t0": 19.9, "t1": 21.6, "gesto": g["b4"]},
    ]


def _bocadillos(t: list[str]) -> list[dict]:
    return [{"quien": "b", "t0": 7.5, "t1": 9.8, "texto": t[0]}, {"quien": "a", "t0": 9.9, "t1": 12.0, "texto": t[1]},
            {"quien": "a", "t0": 17.9, "t1": 19.9, "texto": t[2]}, {"quien": "b", "t0": 19.9, "t1": 21.8, "texto": t[3], "dx": -30}]


# ------------------------------------------------------------------ datos reales
def _datos():
    import json
    return json.loads((Path(__file__).resolve().parents[2] / "data" / "precios.json").read_text(encoding="utf-8"))


NOMBRE = {"trigo": "trigo", "cebada": "cebada", "maiz": "maíz", "centeno": "centeno", "avena": "avena", "triticale": "triticale",
          "alfalfa": "alfalfa", "lechazo": "lechazo"}
ART = {"cebada": "la", "avena": "la", "alfalfa": "la"}


def _rank(datos, hoy, clave):
    import redes
    import temas
    r = redes.ranking(datos, clave, hoy)
    if not r or len(r["filas"]) < 2:
        return None
    filas = [(temas.nombre_corto(l), p["act"], l["fecha"], p) for l, p in r["filas"]]
    return {"u": r["unidad"], "filas": filas}


def _n(x, d=None):
    from paginas import num
    return num(x, d) if d is not None else num(x)


def _f(iso):
    from instagram import corto
    return corto(iso)


def _cuenta(r, clave):
    """La diferencia entre la lonja que más paga y la que menos, llevada a algo que se entienda (un camión o un lote)."""
    (la, pa, *_), (lb, pb, *_) = r["filas"][0], r["filas"][-1]
    dif = pa - pb
    if r["u"] == "€/t":
        return dif, dif * 25, "un camión de 25 toneladas", "En un camión de 25 t"
    if "kg" in r["u"]:
        return dif, dif * 12 * 100, "cien lechazos de 12 kilos vivos (ejemplo)", "100 lechazos de 12 kg"
    return dif, None, "", ""


# ------------------------------------------------------------------ guiones con precios (21:00)
def g_precio(datos, hoy, clave):
    r = _rank(datos, hoy, clave)
    if not r:
        return None
    dif, tot, largo, corto_ = _cuenta(r, clave)
    if not tot or dif < 1 and r["u"] == "€/t":
        return None
    nom, art = NOMBRE[clave], ART.get(clave, "el")
    (la, pa, fa, _), (lb, pb, fb, _) = r["filas"][0], r["filas"][-1]
    dec = 2 if pa < 50 else 0
    return {"bocas": [f"¿Ya has vendido {art} {nom}?", "Todavía no. ¿Dónde pagan más?", f"¡{_n(dif, dec)} {r['u']} de diferencia!", f"{corto_}: {_n(tot, 0)} €."],
            "pizarra": {"titulo": f"{nom.capitalize()}: ¿dónde se paga más?", "sub": f"{r['u']} · última sesión de cada lonja",
                        "filas": [{"izq": l, "der": _n(p, dec), "nota": _f(f), "destacar": i == 0} for i, (l, p, f, _) in enumerate(r["filas"][:4])],
                        "nota": "Precios publicados por cada lonja. Sin portes ni calidad."},
            "gancho": f"{nom.capitalize()}: {_n(tot, 0)} € de diferencia según la lonja",
            "locucion": (f"{nom.capitalize()}. Esta semana la lonja que más paga es {la}, con {_n(pa, dec)} {r['u']}, y la que menos, {lb}, con {_n(pb, dec)}. "
                         f"En {largo} son {_n(tot, 0)} euros de diferencia. Compara todas las lonjas gratis en Lonjas Castilla y León."),
            "texto": [f"💶 {nom.capitalize()}: {la} paga {_n(pa, dec)} {r['u']} ({_f(fa)}) y {lb}, {_n(pb, dec)} {r['u']} ({_f(fb)}).",
                      f"{corto_}: {_n(tot, 0)} € de diferencia. Sin portes ni calidad."]}


def g_camion(datos, hoy, clave):
    r = _rank(datos, hoy, clave)
    if not r or r["u"] != "€/t":
        return None
    dif, tot, *_ = _cuenta(r, clave)
    if dif < 1:
        return None
    nom = NOMBRE[clave]
    (la, pa, fa, _), (lb, pb, fb, _) = r["filas"][0], r["filas"][-1]
    return {"bocas": [f"El camión de {nom} ya está cargado. ¿Adónde lo llevo?", "Espera, que miro las lonjas.", f"¡{_n(tot, 0)} € más por el mismo camión!", "Por eso se compara antes de cargar."],
            "movil": {"sub": f"Un camión de 25 t de {nom}", "nota": "Precios publicados. Sin portes ni calidad.", "tarjetas": [
                {"titulo": la, "texto": f"{_n(pa)} €/t → {_n(pa * 25, 0)} €"},
                {"titulo": lb, "texto": f"{_n(pb)} €/t → {_n(pb * 25, 0)} €", "color": "#9a4a3a"},
                {"titulo": "Diferencia", "texto": f"{_n(tot, 0)} € por camión", "color": "#b5762c"}]},
            "gancho": f"El mismo camión de {nom}: {_n(tot, 0)} € de diferencia",
            "locucion": (f"Un camión de veinticinco toneladas de {nom}. En {la} se paga a {_n(pa)} euros la tonelada; en {lb}, a {_n(pb)}. "
                         f"Son {_n(tot, 0)} euros por el mismo camión. Antes de cargar, compara gratis en Lonjas Castilla y León."),
            "texto": [f"🚚 Un camión de 25 t de {nom}: {la} {_n(pa)} €/t ({_f(fa)}), {lb} {_n(pb)} €/t ({_f(fb)}).",
                      f"Diferencia: {_n(tot, 0)} € por camión. Sin portes ni calidad."]}


def g_adivina(datos, hoy, clave):
    r = _rank(datos, hoy, clave)
    if not r:
        return None
    nom, art = NOMBRE[clave], ART.get(clave, "el")
    (la, pa, fa, _) = r["filas"][0]
    dec = 2 if pa < 50 else 0
    return {"bocas": [f"¿A cuánto crees que pagó {la} {art} {nom}?", "Ni idea… ¿lo miramos?", f"¡{_n(pa, dec)} {r['u']}!", "¿Y tú, lo sabías? Dilo en comentarios."],
            "pizarra": {"titulo": f"¿A cuánto se pagó {art} {nom} en {la}?", "sub": f"Sesión del {_f(fa)}",
                        "filas": [{"izq": l, "der": f"{_n(p, dec)}", "nota": f"{r['u']} · {_f(f)}", "destacar": i == 0} for i, (l, p, f, _) in enumerate(r["filas"][:3])],
                        "nota": "Precios publicados por cada lonja."},
            "gancho": f"¿Sabes a cuánto se paga {art} {nom} esta semana?",
            "locucion": (f"Pregunta: ¿a cuánto pagó {la} {art} {nom} en su última sesión? La respuesta: {_n(pa, dec)} {r['u']}. "
                         f"Todas las lonjas, gratis, en Lonjas Castilla y León."),
            "texto": [f"❓ ¿A cuánto se pagó {art} {nom} en {la}? {_n(pa, dec)} {r['u']} ({_f(fa)}).",
                      "¿Acertaste? Dilo en los comentarios."]}


def g_semana(datos, hoy, clave):
    import reels30
    s = reels30.serie(datos, clave, hoy)
    if not s or len(s[2]) < 4 or s[1] != "€/t":
        return None
    nombre, u, pts = s
    (fa, va), (fb, vb) = max(pts, key=lambda x: x[1]), min(pts, key=lambda x: x[1])
    if va - vb < 1:
        return None
    tot = (va - vb) * 25
    nom = NOMBRE[clave]
    return {"bocas": [f"¿Cuándo vendemos {ART.get(clave, 'el')} {nom}?", "Mira cómo ha ido estas semanas.", f"¡{_n(tot, 0)} € de una semana a otra!", "Por eso hay que mirarlo cada semana."],
            "pizarra": {"titulo": f"{nom.capitalize()} en {nombre}", "sub": "Últimas 8 semanas · €/t",
                        "filas": [{"izq": "Mejor semana", "der": _n(va), "nota": _f(fa), "destacar": True}, {"izq": "Peor semana", "der": _n(vb), "nota": _f(fb)},
                                  {"izq": "Camión de 25 t", "der": f"{_n(tot, 0)} €", "nota": "de diferencia"}],
                        "nota": "Precios publicados por la lonja. Sin portes ni calidad."},
            "gancho": f"Vender {nom} en la peor semana: {_n(tot, 0)} € menos",
            "locucion": (f"{nom.capitalize()} en {nombre}, las últimas ocho semanas. La mejor, {_n(va)} euros la tonelada; la peor, {_n(vb)}. "
                         f"En un camión de veinticinco toneladas son {_n(tot, 0)} euros. Sigue la semana gratis en Lonjas Castilla y León."),
            "texto": [f"📅 {nom.capitalize()} en {nombre}, últimas 8 semanas: mejor {_n(va)} €/t ({_f(fa)}), peor {_n(vb)} €/t ({_f(fb)}).",
                      f"En un camión de 25 t: {_n(tot, 0)} € de diferencia."]}


def g_leer(datos, hoy, clave):
    import temas
    ses = sorted((l for l in datos.get("lonjas", []) if l.get("fecha")), key=lambda l: l["fecha"], reverse=True)
    for l in ses:
        filas = [(p.get("producto", ""), p) for p in l.get("precios", []) if p.get("act") is not None and p.get("ant") is not None and p.get("unidad") == "€/t"]
        if len(filas) >= 3:
            break
    else:
        return None
    sube = next(((n, p) for n, p in filas if p["act"] > p["ant"]), None)
    baja = next(((n, p) for n, p in filas if p["act"] < p["ant"]), None)
    repite = next(((n, p) for n, p in filas if p["act"] == p["ant"]), None)
    elegidas = [x for x in (sube, baja, repite) if x][:3]
    if len(elegidas) < 2:
        return None
    lonja = temas.nombre_corto(l)
    filas_p = [{"izq": (n[:17] + "…") if len(n) > 18 else n, "der": temas.cambio(p), "nota": f"{_n(p['act'])} {p.get('unidad', '')}", "destacar": i == 0} for i, (n, p) in enumerate(elegidas)]
    return {"bocas": ["¿Qué quiere decir «repite»?", "Que no cambia. Si sube o baja, mira cuánto.", "Ahora lo entiendo todo.", "Y en la app salen todas las lonjas."],
            "pizarra": {"titulo": f"{lonja}: así se lee", "sub": f"Sesión del {_f(l['fecha'])}", "filas": filas_p, "nota": "Sube o baja: lo que ha cambiado desde la sesión anterior."},
            "gancho": "Sube, baja, repite: cómo se lee una lonja",
            "locucion": (f"Cómo se lee una lonja. «Repite» quiere decir que el precio no cambia desde la sesión anterior; si sube o baja, "
                         f"se dice cuánto. Por ejemplo, en {lonja}, el {_f(l['fecha'])}. Todas las lonjas, gratis, en Lonjas Castilla y León."),
            "texto": [f"📖 Cómo se lee una lonja: «repite» = no cambia; «sube» o «baja» = lo que ha cambiado desde la sesión anterior.",
                      f"Ejemplo real: {lonja}, sesión del {_f(l['fecha'])}."]}


PRECIOS = {"precio": g_precio, "camion": g_camion, "adivina": g_adivina, "semana": g_semana, "leer": g_leer}

# ------------------------------------------------------------------ guiones de riego (18:47): lo que hace el simulador
def _r(bocas, sub, tarjetas, gancho, loc, texto, gestos=None):
    return {"bocas": bocas, "movil": {"sub": sub, "nota": "Ejemplo de uso", "tarjetas": tarjetas}, "gancho": gancho, "locucion": loc, "texto": texto, "gestos": gestos}


RIEGO = {
    "agua": _r(["¿Cuánta agua le echas al maíz?", "La de siempre. A ojo.", "Pues eso lo quiero yo.", "Gratis y sin clave."], "Tu parcela · maíz",
               [{"titulo": "Tu parcela", "texto": "Recinto del SIGPAC y su relieve"}, {"titulo": "Cultivo y sistema", "texto": "Maíz con pivot, cobertura o goteo", "color": "#2f6b9a"},
                {"titulo": "Balance de la campaña", "texto": "Cuándo regar y cuánto cada vez", "color": "#b5762c"}],
               "¿Cuánta agua le echas? «La de siempre»", "¿Cuánta agua le echas al maíz? Con el simulador de riego marcas tu parcela, eliges cultivo y sistema, y ves cuándo regar y cuánto cada vez. Gratis y sin clave, en Lonjas Castilla y León.",
               ["💧 ¿Cuánta agua le echas al maíz? «La de siempre» (historia inventada).", "En el simulador de riego marcas tu parcela, eliges cultivo y sistema, y ves cuándo regar y cuánto cada vez."]),
    "bomba": _r(["¿Has visto lo que nos ha venido de luz?", "Y no sé ni lo que cuesta cada riego.", "Así lo sé antes de encender la bomba.", "Y con gasóleo, igual."], "Bombeo y energía",
                [{"titulo": "Profundidad del agua", "texto": "A cuántos metros está la de tu pozo"}, {"titulo": "Con qué bombeas", "texto": "Luz o gasóleo, y su precio", "color": "#b5762c"},
                 {"titulo": "Te dice", "texto": "Horas de bomba y coste de cada riego", "color": "#9a4a3a"}],
                "¿Cuánto te cuesta cada riego?", "¿Cuánto cuesta cada riego? En el simulador pones a qué profundidad está el agua, con qué bombeas y el precio, y te dice las horas de bomba y lo que cuesta cada riego. Gratis, en Lonjas Castilla y León.",
                ["⚡ La factura de la bomba no para de subir (historia inventada).", "En el simulador pones la profundidad del agua, con qué bombeas y el precio, y te dice las horas de bomba y lo que cuesta cada riego."], {"b1": "brazos", "a2": "jarras"}),
    "suelo": _r(["¿Cuánto rato abro el goteo?", "Depende de tu suelo.", "Pues a mirarlo.", "Arena, limo y arcilla, de los mapas."], "Suelo de la parcela",
                [{"titulo": "Tu suelo", "texto": "Arena, limo y arcilla de los mapas de suelo"}, {"titulo": "El agua que guarda", "texto": "Si es arenoso, riegos cortos y seguidos", "color": "#b5762c"},
                 {"titulo": "O tu análisis", "texto": "Escribe los datos de tu laboratorio", "color": "#2f6b9a"}],
                "¿Cuánto rato hay que abrir el goteo?", "¿Cuánto rato hay que regar? Depende del suelo. El simulador mira la textura de tu parcela y cuánta agua guarda, o usa tu análisis, y te dice cuándo regar y cuánto. Gratis, en Lonjas Castilla y León.",
                ["🌱 ¿Cuánto rato hay que abrir el goteo? Depende del suelo (historia inventada).", "El simulador mira la textura de tu parcela y cuánta agua guarda, o usa tu análisis, y te dice cuándo regar y cuánto."]),
    "lluvia": _r(["Toda el agua baja por el mismo sitio.", "Haz llover en el simulador y lo ves.", "Así sé dónde poner cada sector.", "Y dónde se encharca."], "Tu parcela en 3D",
                 [{"titulo": "Relieve en 3D", "texto": "El terreno del IGN, con curvas de nivel"}, {"titulo": "Lluvia en 3D", "texto": "Por dónde corre el agua", "color": "#2f6b9a"},
                  {"titulo": "Zonas bajas", "texto": "Dónde se para el agua", "color": "#b5762c"}],
                 "Haz llover sobre tu parcela… en el móvil", "El agua baja toda por el mismo sitio. En el simulador ves tu parcela en tres dimensiones, puedes hacer llover y ver por dónde corre el agua y dónde se encharca. Gratis y sin clave.",
                 ["⛈️ El agua baja toda por el mismo sitio (historia inventada).", "En el simulador ves tu parcela en 3D, haces llover y ves por dónde corre el agua y dónde se encharca."], {"b1": "señala"}),
    "cuaderno": _r(["¿Todavía lo apuntas en la libreta?", "Toda la vida.", "Pues lo pruebo este año.", "Y ves lo que llevas gastado."], "Cuaderno de riegos",
                   [{"titulo": "Cada riego", "texto": "El día, las horas y el contador"}, {"titulo": "Lo que pedía", "texto": "Si regaste lo que pedía el cultivo", "color": "#2f6b9a"},
                    {"titulo": "Lo gastado", "texto": "Agua y dinero de la campaña", "color": "#b5762c"}],
                   "La libreta de riegos, en el móvil", "Apuntar cada riego sigue siendo la mejor costumbre. En el cuaderno de riegos del simulador lo apuntas desde el móvil y ves si regaste lo que pedía el cultivo. Gratis, en Lonjas Castilla y León.",
                   ["📒 ¿Todavía apuntas los riegos en la libreta? (historia inventada)", "En el cuaderno de riegos del simulador lo apuntas desde el móvil y ves si regaste lo que pedía el cultivo y lo que llevas gastado."]),
    "asistente": _r(["No sé ni por dónde empezar.", "Contesta al asistente: te pregunta lo justo.", "Así cualquiera.", "Cultivo, sistema, agua y bomba."], "El asistente",
                    [{"titulo": "¿Qué cultivo?", "texto": "Maíz, remolacha, alfalfa…"}, {"titulo": "¿Qué sistema?", "texto": "Pivot, cobertura, goteo", "color": "#2f6b9a"},
                     {"titulo": "¿De dónde sale el agua?", "texto": "Pozo, canal o balsa", "color": "#b5762c"}],
                    "El simulador de riego te pregunta lo justo", "¿No sabes por dónde empezar? El asistente del simulador de riego te pregunta el cultivo, el sistema, de dónde sale el agua y con qué bombeas. Gratis y sin clave, en Lonjas Castilla y León.",
                    ["🤖 ¿No sabes por dónde empezar con el riego? (historia inventada)", "El asistente del simulador te pregunta cultivo, sistema, de dónde sale el agua y con qué bombeas, y te lleva paso a paso."], {"a2": "rasca"}),
    "sistemas": _r(["¿Goteo o pivot?", "Que lo decidan los números.", "Pues el que menos gaste.", "En tu parcela, con tus datos."], "Simular riego",
                   [{"titulo": "Aspersión", "texto": "Cobertura con tu marco"}, {"titulo": "Pivot", "texto": "Con tus tramos", "color": "#2f6b9a"},
                    {"titulo": "Goteo", "texto": "Goteros y laterales", "color": "#b5762c"}, {"titulo": "Te dice", "texto": "Agua, dinero y trabajo de cada uno", "color": "#7a4a9a"}],
                   "¿Goteo o pivot? Que decidan los números", "¿Goteo, cobertura o pivot? El simulador compara los sistemas en tu parcela y te dice el agua, el dinero y el trabajo de cada uno. Gratis, en Lonjas Castilla y León.",
                   ["🔁 ¿Goteo, cobertura o pivot? (historia inventada)", "El simulador compara los sistemas en tu parcela: agua, dinero y trabajo de cada uno."], {"b1": "brazos", "a2": "niega"}),
    "economia": _r(["¿Me compensa poner riego?", "Mira lo que cuesta ponerlo y regar.", "Ahora lo tengo claro.", "Antes de pedir presupuesto."], "Economía",
                   [{"titulo": "Instalación", "texto": "Lo que cuesta poner el sistema"}, {"titulo": "Cada campaña", "texto": "Energía, agua y mano de obra", "color": "#b5762c"},
                    {"titulo": "Por hectárea", "texto": "Para comparar con tu cosecha", "color": "#2f6b9a"}],
                   "¿Te compensa poner riego?", "¿Te compensa poner riego? En el apartado de economía del simulador ves lo que cuesta poner el sistema y regar cada campaña, por hectárea. Gratis, en Lonjas Castilla y León.",
                   ["💰 ¿Me compensa poner riego? (historia inventada)", "El simulador calcula lo que cuesta poner el sistema y regar cada campaña, por hectárea."]),
    "proyecto": _r(["El instalador me pide datos.", "Llévale el resumen del simulador.", "Así no me lío.", "Todo en una hoja."], "Proyecto y entregables",
                   [{"titulo": "Tu parcela", "texto": "Superficie, relieve y suelo"}, {"titulo": "Diseño", "texto": "Necesidad de agua y caudal", "color": "#2f6b9a"},
                    {"titulo": "Resumen", "texto": "Para la cooperativa o el instalador", "color": "#b5762c"}],
                   "Lo que te pide el instalador, en una hoja", "Cuando el instalador te pide datos, el simulador de riego te hace un resumen: parcela, suelo, necesidad de agua y caudal, listo para llevar. Gratis y sin clave.",
                   ["🧾 El instalador te pide datos de la parcela (historia inventada).", "El simulador te hace un resumen con la parcela, el suelo, la necesidad de agua y el caudal."]),
    "evaluacion": _r(["Unos aspersores mojan más que otros.", "Haz la evaluación en campo.", "Así sé dónde falla.", "Con unos vasos y el móvil."], "Evaluación en campo",
                     [{"titulo": "Mide", "texto": "Lo que recoge cada vaso"}, {"titulo": "Uniformidad", "texto": "Si todo recibe lo mismo", "color": "#2f6b9a"},
                      {"titulo": "Dónde falla", "texto": "Qué zona riega de más o de menos", "color": "#b5762c"}],
                     "¿Tus aspersores riegan todos igual?", "¿Tus aspersores riegan todos igual? Con la evaluación en campo del simulador mides lo que recoge cada vaso y ves la uniformidad y dónde falla. Gratis, en Lonjas Castilla y León.",
                     ["🥤 Unos aspersores mojan más que otros (historia inventada).", "Con la evaluación en campo del simulador mides lo que recoge cada vaso y ves la uniformidad y dónde falla."], {"b1": "señala"}),
    "abonado": _r(["¿Y si abono con el riego?", "Mira antes el agua y los filtros.", "No sabía que se podía calcular.", "Agua, filtrado y abonado."], "Agua, filtrado y abonado",
                  [{"titulo": "Calidad del agua", "texto": "Lo que trae tu agua"}, {"titulo": "Filtrado", "texto": "Qué filtro necesitas", "color": "#2f6b9a"},
                   {"titulo": "Abonado", "texto": "Abonar con el riego", "color": "#b5762c"}],
                  "Abonar con el riego, bien calculado", "¿Quieres abonar con el riego? El simulador mira la calidad de tu agua, el filtro que necesitas y el abonado con el riego. Gratis y sin clave, en Lonjas Castilla y León.",
                  ["🧪 ¿Abonar con el riego? (historia inventada)", "El simulador mira la calidad de tu agua, el filtro que necesitas y el abonado con el riego."]),
}

# ------------------------------------------------------------------ calendario: (mundo, guion) para cada día y franja
ORDEN_MUNDOS = list(MUNDOS)
ORDEN_RIEGO = ["agua", "bomba", "suelo", "lluvia", "cuaderno", "asistente", "sistemas", "economia", "proyecto", "evaluacion", "abonado", "agua"]
ORDEN_PRECIOS = [("precio", "trigo"), ("camion", "cebada"), ("adivina", "maiz"), ("semana", "trigo"), ("leer", None), ("precio", "centeno"),
                 ("camion", "trigo"), ("adivina", "lechazo"), ("semana", "cebada"), ("precio", "avena"), ("camion", "triticale"), ("adivina", "cebada")]
RESERVA = [("precio", "trigo"), ("precio", "cebada"), ("camion", "trigo"), ("adivina", "trigo"), ("leer", None)]
# los mundos que pegan con cada riego (si no, el que toque)
MUNDO_RIEGO = {"agua": "vega-pivot", "bomba": "paramo-atardecer", "suelo": "huerta-primavera", "lluvia": "ladera-tormenta", "evaluacion": "regadio-escarcha"}
MUNDO_CAMION = ["nave-sol", "rastrojo-tarde"]


def plan(hoy: date) -> dict | None:
    """Qué historia toca hoy en cada franja (o None fuera de las fechas)."""
    if not (INICIO <= hoy <= FIN):
        return None
    i = (hoy - INICIO).days
    riego = ORDEN_RIEGO[i % len(ORDEN_RIEGO)]
    m_r = MUNDO_RIEGO.get(riego) if i < 6 else None
    m_r = m_r or ORDEN_MUNDOS[(i * 3 + 1) % len(ORDEN_MUNDOS)]
    tpl, clave = ORDEN_PRECIOS[i % len(ORDEN_PRECIOS)]
    m_p = MUNDO_CAMION[i % 2] if tpl == "camion" else ORDEN_MUNDOS[(i * 3 + 5) % len(ORDEN_MUNDOS)]
    if m_p == m_r:
        m_p = ORDEN_MUNDOS[(ORDEN_MUNDOS.index(m_p) + 1) % len(ORDEN_MUNDOS)]
    return {"tarde": {"tipo": "riego", "guion": riego, "mundo": m_r, "var": i, "pareja": i * 2},
            "diario": {"tipo": "precios", "guion": tpl, "clave": clave, "mundo": m_p, "var": i + 1, "pareja": i * 2 + 1}}


def _spec(p: dict, g: dict) -> dict:
    esc = escena(p["mundo"], p["var"])
    spec = {"ficcion": True, "duracion": DUR, "aviso": "Historia inventada" + ("; precios de verdad" if p["tipo"] == "precios" else ""),
            "mundo": copy.deepcopy(MUNDOS[p["mundo"]]["mundo"]), "personajes": _personajes(p["pareja"], esc),
            "acciones": _acciones(esc, g.get("gestos")), "bocadillos": _bocadillos(g["bocas"]), "planos": esc["planos"],
            "rotulos": [{"t0": 0.4, "t1": 3.5, "texto": g["gancho"], "y": 1540, "tam": 74}],
            "cierre": {"titulo": "Simulador de riego" if p["tipo"] == "riego" else "Lonjas CyL", "t0": 21.8,
                       "texto": "Gratis y sin clave, con tu parcela del SIGPAC." if p["tipo"] == "riego" else "Todas las lonjas de Castilla y León, gratis y sin registro.",
                       "boton": "Enlace del perfil → Herramientas" if p["tipo"] == "riego" else "Enlace del perfil · Precios de hoy"}}
    if g.get("movil"):
        spec["moviles"] = [{"t0": 12.2, "t1": 17.8, **g["movil"], **({"cabecera": "Lonjas CyL · precios"} if p["tipo"] == "precios" else {})}]
    if g.get("pizarra"):
        spec["pizarras"] = [{"t0": 12.2, "t1": 17.8, **g["pizarra"]}]
    if p["tipo"] == "precios":
        spec["marca"] = "LONJAS CyL · PRECIOS DE VERDAD"
    return spec


def guion(p: dict, datos: dict, hoy: date) -> dict | None:
    if p["tipo"] == "riego":
        return RIEGO[p["guion"]]
    g = PRECIOS[p["guion"]](datos, hoy, p["clave"]) if p.get("clave") or p["guion"] == "leer" else None
    for tpl, clave in [] if g else RESERVA:             # sin datos para lo previsto: uno de reserva, siempre con datos reales
        g = PRECIOS[tpl](datos, hoy, clave)
        if g:
            p.update(guion=tpl, clave=clave)
            break
    return g


def item(franja: str, hoy: date, datos: dict | None = None) -> dict | None:
    """El reel de hoy en esa franja («tarde» o «diario»), listo para redes.crear_archivos (tipo «tres» con página propia)."""
    pl = plan(hoy)
    if not pl or franja not in pl:
        return None
    p = dict(pl[franja])
    datos = datos or _datos()
    g = guion(p, datos, hoy)
    if not g:
        return None
    import locucion
    import redes
    from instagram import etiquetas
    import reels30
    import campana
    spec = _spec(p, g)
    llamada = reels30.LLAMADA_RIEGO if p["tipo"] == "riego" else campana.LLAMADA
    texto = "\n".join([g["texto"][0], "", llamada, *g["texto"][1:], "",
                       "Historia inventada: las personas no existen" + ("; los precios son los publicados por las lonjas." if p["tipo"] == "precios" else "; lo que hace la herramienta, sí."),
                       redes.aviso_voz(), "", etiquetas(*(("#regadio", "#riego") if p["tipo"] == "riego" else ("#lonjas", "#cereal")), "#agricultores", "#castillayleon")])[:2150]
    base = f"{hoy}-{franja}-h3d-{p['guion']}"
    voz = locucion.decir(g["locucion"]) if hasattr(locucion, "decir") else g["locucion"]
    return {"tipo": "tres", "n": 0, "id": base, "texto": texto, "video": base + ".mp4", "spec": spec, "pagina": "historias/escena.html",
            "voz": True, "guion": voz, "hora_utc": "17:47" if franja == "tarde" else "20:00", "h3d": p}


# ------------------------------------------------------------------ 14:30: vídeos de los plugins, todos en 3D y con datos reales
# monedas (money-split), dominó (chain-reaction), videojuego de vóxeles (pixel-game), diorama de papel (papercut)
# silo abierto en corte (cross-section) y muñeco de plastilina con rayos X de la cartera (zack-d-films).
EXTRA = {"2026-12-31": ("monedas", "trigo"), "2027-01-01": ("pixel", "cebada"), "2027-01-02": ("silo", "trigo"),
         "2027-01-03": ("papel", "cebada"), "2027-01-04": ("domino", "centeno"), "2027-01-05": ("cartera", "trigo"),
         "2027-01-06": ("silo", "maiz"), "2027-01-07": ("monedas", "cebada"), "2027-01-08": ("papel", "centeno"),
         "2027-01-09": ("pixel", "triticale"), "2027-01-10": ("cartera", "cebada")}
CAMIONES = 24          # ejemplo de una cosecha: 100 ha × 6 t/ha = 600 t = 24 camiones de 25 t
PAGINA = {"monedas": "videos/monedas.html", "domino": "videos/domino.html", "pixel": "videos/pixel.html", "papel": "papel/escena.html",
          "silo": "videos/silo.html", "cartera": "videos/cartera.html"}
CON_PAPEL = ("trigo", "cebada", "centeno", "triticale")     # el diorama dibuja una espiga: no vale para maíz ni avena


def _miles(n: float) -> str:
    return f"{round(n):,}".replace(",", ".")


def _tres(filas: list) -> list:
    """Las tres lonjas que salen en el vídeo: la que más paga, una del medio y la que menos (la diferencia es la de verdad)."""
    return filas if len(filas) <= 3 else [filas[0], filas[len(filas) // 2], filas[-1]]


def extra(hoy: date, datos: dict | None = None) -> dict | None:
    """El vídeo de las 14:30: monedas, dominó, videojuego o papel, con los precios publicados por las lonjas."""
    e = EXTRA.get(hoy.isoformat())
    if not e:
        return None
    datos = datos or _datos()
    estilo, clave = e
    r = None
    for c in [clave, "trigo", "cebada", "centeno"]:
        if estilo == "papel" and c not in CON_PAPEL:
            continue
        r = _rank(datos, hoy, c)
        if r and r["u"] == "€/t" and r["filas"][0][1] - r["filas"][-1][1] >= 1:
            clave = c
            break
    else:
        return None
    nom, art = NOMBRE[clave], ART.get(clave, "el")
    sel = _tres(r["filas"])
    (la, pa, fa, _), (lb, pb, fb, _) = r["filas"][0], r["filas"][-1]
    dif = pa - pb
    from instagram import etiquetas
    import campana
    import redes
    lista = [f"• {l}: {_n(p)} €/t ({_f(f)})" for l, p, f, _ in sel]
    cuenta = f"Entre {la} y {lb}: {_n(dif)} €/t, {_miles(dif * 25)} € por un camión de 25 t. Sin portes ni calidad."
    spec = {"vueltas": 2, "marca": "LONJAS CyL · PRECIOS DE VERDAD", "llamada": ["Compara todas las lonjas, gratis", "Enlace del perfil · Precios de hoy"]}
    if estilo == "monedas":
        spec["datos"] = {"producto": nom.upper(), "filas": [[l, round(p * 25)] for l, p, *_ in sel], "nota": "Precios publicados por cada lonja. Sin portes ni calidad."}
        texto = [f"🪙 Un camión de 25 t de {nom}: lo que paga cada lonja, en monedas.",
                 *[f"• {l}: {_n(p)} €/t × 25 t = {_miles(p * 25)} € ({_f(f)})" for l, p, f, _ in sel],
                 f"Entre {la} y {lb}: {_miles(dif * 25)} € por el mismo camión. Sin portes ni calidad."]
        voz = (f"Un camión de veinticinco toneladas de {nom}. {la} paga {_miles(pa * 25)} euros; {lb}, {_miles(pb * 25)}. "
               f"La diferencia, {_miles(dif * 25)} euros, en oro. Compara gratis en Lonjas Castilla y León.")
    elif estilo == "domino":
        tot = dif * 25 * CAMIONES
        spec["datos"] = {"tags": [f"{_n(dif)} €/t de diferencia", f"× 25 t: {_miles(dif * 25)} €", f"× 12 camiones: {_miles(dif * 25 * 12)} €", f"× 24 camiones: {_miles(tot)} €"],
                         "rotulos": [[0, f"{_n(dif)} €/t"], [0.5, "PARECE POCO"], [1.2, "EN TU COSECHA"], [1.7, f"≈{_miles(tot)} €"], [3.0, nom.upper()]],
                         "nota": f"Ejemplo: 100 ha × 6 t/ha = 24 camiones. Diferencia real {la}–{lb}, sin portes ni calidad."}
        texto = [f"🧱 {_n(dif)} €/t parece poco… hasta que lo multiplicas.",
                 f"{nom.capitalize()} esta semana: {la} {_n(pa)} €/t ({_f(fa)}), {lb} {_n(pb)} €/t ({_f(fb)}).",
                 f"En un camión de 25 t: {_miles(dif * 25)} €. En una cosecha de ejemplo de 100 ha a 6 t/ha (24 camiones): {_miles(tot)} €."]
        voz = (f"{_n(dif)} euros por tonelada parece poco. En un camión de {nom} son {_miles(dif * 25)} euros. En una cosecha de cien hectáreas, "
               f"unos {_miles(tot)}. Compara gratis en Lonjas Castilla y León.")
    elif estilo == "pixel":
        spec["datos"] = {"producto": nom.upper(), "filas": [[l, _n(p)] for l, p, *_ in sel], "camion": round(dif * 25),
                         "nota": "Precios publicados por cada lonja (€/t). Sin portes ni calidad."}
        texto = [f"🎮 Vender {art} {nom}, nivel 1-1. Jefe final: «vender a ciegas». Tu arma: comparar lonjas.", *lista, cuenta]
        voz = (f"Nivel uno: vender {art} {nom}. Jefe final: vender a ciegas. Tu arma: comparar lonjas. {la} paga {_n(pa)} euros la tonelada; "
               f"{lb}, {_n(pb)}. Son {_miles(dif * 25)} euros más por camión. Compara gratis en Lonjas Castilla y León.")
    elif estilo == "papel":
        spec = {"vueltas": 2, "titulo": [f"Un grano de {nom}:", "de la siembra a la lonja"],
                "etapas": [{"hasta": 1.2, "texto": "OCTUBRE · SE SIEMBRA"}, {"hasta": 1.9, "texto": "NOVIEMBRE · NACE"},
                           {"hasta": 2.9, "texto": "ENERO · AGUANTA LA HELADA"}, {"hasta": 3.7, "texto": "ABRIL · ESPIGA"},
                           {"hasta": 4.6, "texto": "JUNIO · SE DORA"}, {"hasta": 99, "texto": "Y LLEGA A LA LONJA"}],
                "cartel": {"arriba": f"{nom.upper()} · LA QUE MÁS PAGA", "grande": f"{_n(pa)} €/t", "abajo": f"{la} ({_f(fa)})",
                           "fecha": f"{_n(dif)} €/t más que {lb}"},
                "pie": "Precios publicados por cada lonja · Lonjas CyL"}
        texto = [f"🌾 Un grano de {nom}: de la siembra a la lonja en 6 segundos.",
                 "Se siembra en otoño, aguanta las heladas, espiga en primavera y se dora en verano. Y entonces… ¿a cuánto lo pagan?", *lista, cuenta]
        voz = (f"Un grano de {nom}: se siembra en otoño, aguanta el invierno, espiga en primavera y se dora en verano. Y al final, la lonja: "
               f"{la} paga {_n(pa)} euros la tonelada, {_n(dif)} más que {lb}. Compara gratis en Lonjas Castilla y León.")
    elif estilo == "silo":
        spec["datos"] = {"producto": nom.upper(), "toneladas": 100, "filas": [[la, pa], [lb, pb]],
                         "nota": "Silo de ejemplo con 100 t. Precios publicados por cada lonja, sin portes ni calidad."}
        texto = [f"🔎 ¿Qué hay dentro de tu silo? 100 t de {nom} (silo de ejemplo) y lo que valen en cada lonja.",
                 f"• En {la}: {_n(pa)} €/t × 100 t = {_miles(pa * 100)} € ({_f(fa)})",
                 f"• En {lb}: {_n(pb)} €/t × 100 t = {_miles(pb * 100)} € ({_f(fb)})",
                 f"El mismo silo, {_miles(dif * 100)} € de diferencia. Sin portes ni calidad."]
        voz = (f"¿Qué hay dentro de tu silo? Cien toneladas de {nom}. En {la} valen {_miles(pa * 100)} euros; en {lb}, {_miles(pb * 100)}. "
               f"El mismo silo, {_miles(dif * 100)} euros de diferencia. Compara gratis en Lonjas Castilla y León.")
    elif estilo == "cartera":
        spec["datos"] = {"producto": nom.upper(), "filas": [[la, pa], [lb, pb]], "camion": round(dif * 25),
                         "nota": "Un camión de 25 t. Precios publicados por cada lonja, sin portes ni calidad."}
        texto = [f"🤔 ¿Y si vendes {art} {nom} en la lonja que más paga?", *lista,
                 f"En un camión de 25 t: {_miles(dif * 25)} € más en tu cartera ({la} frente a {lb}). Sin portes ni calidad."]
        voz = (f"¿Y si vendes {art} {nom} en la lonja que más paga? {la}, {_n(pa)} euros la tonelada; {lb}, {_n(pb)}. "
               f"En un camión de veinticinco toneladas, {_miles(dif * 25)} euros más en tu cartera. Compara gratis en Lonjas Castilla y León.")
    else:
        return None
    base = f"{hoy}-extra-{estilo}-{clave}"
    import locucion
    t = "\n".join([texto[0], "", campana.LLAMADA, *texto[1:], "", redes.aviso_voz(), "", etiquetas("#lonjas", "#cereal", "#agricultores", "#castillayleon")])[:2150]
    return {"tipo": "tres", "n": 0, "id": base, "texto": t, "video": base + ".mp4", "pagina": PAGINA[estilo], "voz": True,
            "guion": locucion.decir(voz), "hora_utc": "13:30", "spec": spec}


def item_franja(franja: str, hoy: date, datos: dict | None = None) -> dict | None:
    """Lo que publica el robot en esa franja del 30 dic al 10 ene (3 reels al día, todos en 3D)."""
    if franja == "extra":
        return extra(hoy, datos)
    return item(franja, hoy, datos)


if __name__ == "__main__":
    import json
    d = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else date.today()
    for f in ("tarde", "diario"):
        it = item(f, d)
        print(f, it and it["id"], it and it["h3d"]["mundo"])
        if it:
            print(it["texto"][:400]); print("VOZ:", it["guion"]); print()
