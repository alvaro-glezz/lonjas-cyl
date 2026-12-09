"""Renderiza un reel 2D con estética de dibujo animado (scraper/dos/escena.html, canvas) en Chromium sin pantalla.

  render(spec, destino, voz=None)   spec = {"estilo": uno de ESTILOS (13 paletas, ver dos/escena.js),
                                            "escenas": [{"tipo": "portada"|"barras"|"pizarra"|"notas"|"consejo"|"camino"|"dato"|"curva"|"cierre", "dur": s, ...}]}
Mismo motor de vídeo que los reels 3D (tres3d.render), con otra página.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

PAGINA = Path(__file__).resolve().parent / "dos" / "escena.html"
ESTILOS = ["papel", "cuaderno", "pizarra", "noche", "navidad", "kraft", "menta", "trigal", "cielo", "terracota", "lavanda", "periodico", "invierno"]


def render(spec: dict, destino: Path, voz: Path | None = None, fps: int = 30) -> Path:
    import tres3d
    return tres3d.render(spec, destino, voz=voz, fps=fps, pagina=PAGINA)


def fotogramas(spec: dict, carpeta: Path, momentos: list[float]) -> list[Path]:
    """Guarda unos cuantos fotogramas sueltos (PNG/JPEG) para revisar el diseño sin hacer el vídeo."""
    import base64
    from playwright.sync_api import sync_playwright
    carpeta.mkdir(parents=True, exist_ok=True)
    out = []
    with sync_playwright() as p:
        nav = p.chromium.launch(args=["--allow-file-access-from-files"])
        pag = nav.new_page(viewport={"width": 1080, "height": 1920})
        errores: list[str] = []
        pag.on("pageerror", lambda e: errores.append(str(e)))
        pag.goto(PAGINA.as_uri())
        pag.wait_for_function("window.listo === true", timeout=60000)
        pag.evaluate("spec => montar(spec)", spec)
        for t in momentos:
            url = pag.evaluate("t => cuadro(t)", t)
            if errores:
                raise RuntimeError("Error en la escena 2D: " + errores[0])
            f = carpeta / f"cuadro-{t:05.1f}.jpg"
            f.write_bytes(base64.b64decode(url.split(",", 1)[1]))
            out.append(f)
        nav.close()
    return out


if __name__ == "__main__":
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print(render(spec, Path(sys.argv[2])))
