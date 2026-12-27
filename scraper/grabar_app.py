"""Graba la propia app (simulador de riego, panel/terreno.html) como si fuera un móvil y monta un reel 1080×1920.

Un Chromium sin pantalla maneja la página de verdad (datos reales del SIGPAC y del IGN), con un dedo que marca cada
toque, un rótulo abajo y la marca arriba; la imagen sale del «screencast» de Chromium y los ratos de carga se
recortan solos (cada cuadro dura como mucho MAX_QUIETO s). Después se mezcla la voz y la música como en los demás reels.

  python grabar_app.py app-3d destino.mp4      (necesita red: en GitHub Actions)
"""
from __future__ import annotations

import base64
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

WEB = "https://lonjas-cyl-khaki.vercel.app"
URL = WEB + "/panel/terreno.html"
FPS, MAX_QUIETO = 30, 1.1
# Zonas regables de Castilla y León donde buscar un recinto de tierra arable en regadío (lon, lat)
PUNTOS = [(-4.5852, 41.5905), (-4.6110, 41.5842), (-5.5270, 42.2925), (-5.8805, 42.4620), (-5.3950, 41.5205),
          (-4.9500, 41.4700), (-5.6010, 42.3520), (-4.7600, 41.4300), (-5.7400, 41.5100), (-3.9700, 41.6200)]

CAPA = r"""
(() => {
  const css = `#__marca{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;background:rgba(20,40,32,.86);color:#f4efe2;
    font:600 15px/1 system-ui,sans-serif;padding:8px 14px;border-radius:999px;letter-spacing:.02em;pointer-events:none;white-space:nowrap}
  #__rot{position:fixed;left:16px;right:16px;bottom:22px;z-index:99999;text-align:center;font:800 27px/1.15 system-ui,sans-serif;color:#fff;
    text-shadow:0 0 4px #000,0 2px 6px rgba(0,0,0,.8);pointer-events:none;transition:opacity .25s,transform .25s}
  #__rot.oculto{opacity:0;transform:translateY(12px)}
  .__dedo{position:fixed;z-index:99998;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.55);
    border:3px solid rgba(31,77,43,.9);pointer-events:none;animation:__toque .7s ease-out forwards}
  @keyframes __toque{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.5);opacity:0}}
  #__fin{position:fixed;inset:0;z-index:100000;background:rgba(20,46,31,.94);color:#fbf5e8;display:flex;flex-direction:column;align-items:center;
    justify-content:center;gap:18px;text-align:center;font-family:system-ui,sans-serif;opacity:0;transition:opacity .5s;pointer-events:none}
  #__fin b{font-size:44px} #__fin span{font-size:21px;color:#cfe3d3;max-width:340px} #__fin i{font-style:normal;background:#f2c14e;color:#1f2a22;
    font-weight:800;font-size:20px;padding:12px 20px;border-radius:999px;margin-top:10px}`;
  const poner = () => {
    if (document.getElementById('__marca')) return;
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    const m = document.createElement('div'); m.id = '__marca'; m.textContent = 'LONJAS CyL · SIMULADOR DE RIEGO'; document.body.appendChild(m);
    const r = document.createElement('div'); r.id = '__rot'; r.className = 'oculto'; document.body.appendChild(r);
    const f = document.createElement('div'); f.id = '__fin'; document.body.appendChild(f);
    document.addEventListener('pointerdown', e => { const d = document.createElement('div'); d.className = '__dedo'; d.style.left = e.clientX + 'px';
      d.style.top = e.clientY + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 800); }, true);
  };
  window.__rot = (t) => { poner(); const r = document.getElementById('__rot'); if (!t) { r.className = 'oculto'; return; } r.textContent = t; r.className = ''; };
  window.__fin = (titulo, texto, boton) => { poner(); const f = document.getElementById('__fin');
    f.innerHTML = `<b>${titulo}</b><span>${texto}</span><i>${boton}</i>`; f.style.opacity = 1; };
  if (document.readyState !== 'loading') poner(); else document.addEventListener('DOMContentLoaded', poner);
})();
"""

GRABACIONES = {
    "app-3d": {
        "gancho": "Tu parcela del SIGPAC, en 3D, en un minuto",
        "locucion": ("Así se usa el simulador de riego de Lonjas Castilla y León. Escribes la referencia de tu parcela del SIGPAC "
                     "y aparece en el mapa, con su superficie, su pendiente y su altitud. La abres en tres dimensiones, con el relieve "
                     "real, y ves las curvas de nivel, por dónde baja el agua y dónde se para. Gratis y sin clave."),
        "texto": ["📱 Así se usa el simulador de riego: grabado en la propia app, con una parcela real de regadío.",
                  "Escribes la referencia SIGPAC, ves la superficie, la pendiente y la altitud, la abres en 3D con el relieve del IGN y ves las curvas de nivel, por dónde baja el agua y dónde se para."],
    },
    "app-suelo": {
        "gancho": "Cuánta agua pide tu maíz, según tu suelo",
        "locucion": ("Segundo paso: el suelo. El simulador busca la textura de tu parcela en el mapa mundial de suelos, o escribes "
                     "tu análisis. Eliges el cultivo, por ejemplo maíz, y te calcula cuánta agua necesita en un año seco. "
                     "Gratis y sin clave, en Lonjas Castilla y León."),
        "texto": ["📱 El simulador de riego por dentro: suelo y cultivo, grabado en la propia app con una parcela real.",
                  "Busca la textura de tu suelo (o escribes tu análisis), eliges el cultivo y te calcula cuánta agua necesita en un año seco."],
    },
}
FIN = ("Simulador de riego", "Gratis y sin clave, con tu parcela del SIGPAC.", "Enlace del perfil → Herramientas")


def _ref(r: dict) -> str:
    x = r["ref"]
    return ":".join(str(x[k]) for k in ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"))


async def elegir_recinto(pag) -> str:
    """Un recinto real de tierra arable en regadío (de 1,5 ha o más) en alguna zona regable de la lista."""
    for lon, lat in PUNTOS:
        try:
            resp = await pag.request.get(f"{WEB}/api/terreno?accion=recinto&lon={lon}&lat={lat}", timeout=30000)
            r = await resp.json()
            if not resp.ok:
                print(f"[grabar] {lon},{lat}: HTTP {resp.status} {str(r)[:120]}")
        except Exception as e:  # noqa: BLE001
            print(f"[grabar] {lon},{lat}: {e}"); continue
        for rc in r.get("recintos", []):
            print(f"[grabar] {lon},{lat}: {_ref(rc)} uso={rc.get('uso')} regadio={rc.get('regadio')} superficie={rc.get('superficie')}")
            sup = rc.get("superficie") or 0
            ha = sup / 10000 if sup > 1000 else sup                  # el SIGPAC da m² o ha según la versión
            if rc.get("uso") in ("TA", "TH") and (rc.get("regadio") or 0) > 0 and ha >= 1.5:
                print(f"[grabar] Recinto elegido: {_ref(rc)} ({rc['uso']}, {ha:.1f} ha)")
                return _ref(rc)
    raise RuntimeError("No encontré un recinto de regadío en las zonas de la lista")


async def _toque(pag, sel: str):
    el = pag.locator(sel).first
    await el.scroll_into_view_if_needed()
    await pag.wait_for_timeout(350)
    b = await el.bounding_box()
    await pag.mouse.click(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)


async def _escribir(pag, sel: str, texto: str):
    await _toque(pag, sel)
    await pag.locator(sel).first.fill("")
    await pag.keyboard.type(texto, delay=85)


async def _ver(pag, sel: str, pausa: float = 0.9):
    await pag.evaluate("s => document.querySelector(s).scrollIntoView({behavior: 'smooth', block: 'start'})", sel)
    await pag.wait_for_timeout(int(pausa * 1000))


CUENTA: list = []


async def _rot(pag, t: str):
    if CUENTA:
        print(f"[grabar] {time.monotonic() - CUENTA[1]:5.1f} s · {len(CUENTA[0])} cuadros · «{t}»")
    await pag.evaluate("t => __rot(t)", t)


async def guion_app_3d(pag, ref: str):
    await _rot(pag, "Escribe la referencia de tu parcela")
    await _escribir(pag, "#ref", ref)
    await pag.wait_for_timeout(400)
    await _toque(pag, "#f-ref button[type=submit]")
    await pag.wait_for_selector("#b-3d:not([disabled])", timeout=60000)
    await pag.wait_for_timeout(1500)
    await _rot(pag, "Superficie, pendiente y altitud")
    await _ver(pag, "#zona", 3.0)
    await _rot(pag, "Ábrela en 3D, con el relieve real")
    await _toque(pag, "#b-3d")
    await pag.wait_for_selector("#visor:not([hidden])", timeout=60000)
    await pag.wait_for_timeout(3500)
    lienzo = await pag.locator("#visor-lienzo").bounding_box()
    cx, cy = lienzo["x"] + lienzo["width"] / 2, lienzo["y"] + lienzo["height"] / 2
    await pag.mouse.move(cx, cy); await pag.mouse.down()
    for i in range(40):
        await pag.mouse.move(cx - i * 3.5, cy + i * 0.6); await pag.wait_for_timeout(45)
    await pag.mouse.up()
    await pag.wait_for_timeout(1200)
    # la lluvia en 3D es demasiado pesada para el Chromium sin tarjeta gráfica de GitHub: se vuelve al mapa
    await _toque(pag, "#b-volver")
    await pag.wait_for_selector("#visor", state="hidden", timeout=30000)
    await _rot(pag, "Curvas de nivel y por dónde baja el agua")
    await pag.evaluate("() => window.scrollTo({top: 0, behavior: 'smooth'})")
    await pag.wait_for_timeout(2600)
    await _toque(pag, "#capas [data-color=pendiente]")
    await _rot(pag, "La pendiente, en colores")
    await pag.evaluate("() => window.scrollTo({top: 0, behavior: 'smooth'})")
    await pag.wait_for_timeout(2600)
    await _rot(pag, "Y los puntos bajos, donde se para el agua")
    await pag.wait_for_timeout(2600)


async def guion_app_suelo(pag, ref: str):
    await _rot(pag, "Tu parcela del SIGPAC")
    await _escribir(pag, "#ref", ref)
    await _toque(pag, "#f-ref button[type=submit]")
    await pag.wait_for_selector("#b-3d:not([disabled])", timeout=60000)
    await pag.wait_for_selector("#suelo:not([hidden])", timeout=30000)
    await _rot(pag, "Su suelo, del mapa mundial de suelos")
    await _ver(pag, "#suelo", 1.2)
    await _toque(pag, "#su-buscar")
    try:
        await pag.wait_for_function("() => !document.querySelector('#su-buscar').disabled && document.querySelector('#su-arena1').value !== '40'", timeout=25000)
    except Exception:  # noqa: BLE001
        print("[grabar] SoilGrids no respondió: sigo con los valores de la página")
    await pag.wait_for_timeout(1200)
    await _rot(pag, "O escribe tu análisis")
    await _toque(pag, "#su-calcular")
    await pag.wait_for_selector("#su-res:not([hidden])", timeout=30000)
    await _ver(pag, "#su-res", 2.6)
    await _rot(pag, "Elige el cultivo: maíz")
    await _ver(pag, "#diseno", 1.0)
    await pag.select_option("#dz-cultivo", "maiz")
    await pag.wait_for_timeout(600)
    await _toque(pag, "#dz-calcular")
    await pag.wait_for_selector("#dz-res:not([hidden])", timeout=60000)
    await _rot(pag, "Cuánta agua necesita en un año seco")
    await _ver(pag, "#dz-res", 4.5)


async def _grabar(nombre: str, fotos: Path | None = None) -> list[tuple[float, bytes]]:
    import asyncio
    from playwright.async_api import async_playwright
    cuadros: list[tuple[float, bytes]] = []
    async with async_playwright() as p:
        nav = await p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = await nav.new_context(viewport={"width": 432, "height": 768}, device_scale_factor=2.0, is_mobile=True, bypass_csp=True,
                                    locale="es-ES", timezone_id="Europe/Madrid")   # bypass_csp: la capa de rótulos lleva su <style>
        await ctx.add_init_script(CAPA)
        pag = await ctx.new_page()
        errores: list[str] = []
        pag.on("pageerror", lambda e: errores.append(str(e)))
        ref = await elegir_recinto(pag)
        await pag.goto(URL, wait_until="networkidle", timeout=90000)
        await pag.wait_for_selector("#app:not([hidden])", timeout=60000)
        await pag.wait_for_timeout(2500)
        cdp = await ctx.new_cdp_session(pag)

        def cuadro(ev):
            cuadros.append((time.monotonic(), base64.b64decode(ev["data"])))
            asyncio.ensure_future(cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]}))
        cdp.on("Page.screencastFrame", cuadro)
        CUENTA[:] = [cuadros, time.monotonic()]
        await cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 88, "maxWidth": 1080, "maxHeight": 1920, "everyNthFrame": 1})
        await pag.wait_for_timeout(800)
        try:
            await {"app-3d": guion_app_3d, "app-suelo": guion_app_suelo}[nombre](pag, ref)
        finally:
            if fotos:
                await pag.screenshot(path=str(fotos))
        await _rot(pag, "")
        await pag.evaluate("([a, b, c]) => __fin(a, b, c)", list(FIN))
        await pag.wait_for_timeout(3200)
        await cdp.send("Page.stopScreencast")
        if errores:
            print("[grabar] Errores de la página:", errores[:3])
        await nav.close()
    return cuadros


def grabar(nombre: str, destino: Path) -> list[tuple[float, bytes]]:
    import asyncio
    return asyncio.run(_grabar(nombre))


def montar(cuadros: list[tuple[float, bytes]], destino: Path, minimo: float = 0.0) -> float:
    """Cuadros con su hora → vídeo a 30 fps; cada cuadro dura lo que tardó el siguiente, como mucho MAX_QUIETO."""
    import io
    from PIL import Image
    ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", str(destino)], stdin=subprocess.PIPE)
    marcas = [0.0]                                   # tiempo comprimido: las esperas largas se recortan a MAX_QUIETO
    for i in range(1, len(cuadros)):
        marcas.append(marcas[-1] + min(cuadros[i][0] - cuadros[i - 1][0], MAX_QUIETO))
    fin = marcas[-1] + 2.5
    total, ultimo, j, actual = 0.0, None, -1, -1
    for k in range(int(fin * FPS)):
        t = k / FPS
        while j + 1 < len(cuadros) and marcas[j + 1] <= t:
            j += 1
        if j != actual:
            img = Image.open(io.BytesIO(cuadros[j][1])).convert("RGB")
            if img.size != (1080, 1920):
                f = min(1080 / img.width, 1920 / img.height)
                img = img.resize((round(img.width * f), round(img.height * f)), Image.LANCZOS)
                lienzo = Image.new("RGB", (1080, 1920), (20, 46, 31)); lienzo.paste(img, ((1080 - img.width) // 2, (1920 - img.height) // 2)); img = lienzo
            ultimo, actual = img.tobytes(), j
        ff.stdin.write(ultimo); total += 1 / FPS
    while ultimo and total < minimo:                  # que quepa toda la voz: se queda el cierre en pantalla
        ff.stdin.write(ultimo); total += 1 / FPS
    ff.stdin.close(); ff.wait()
    return total


def reel(it: dict, destino: Path) -> Path:
    import redes
    nombre = it["grabacion"]
    destino.parent.mkdir(parents=True, exist_ok=True)
    habla = redes.voz(it["guion"], destino.with_name(destino.stem + "-voz.wav")) if it.get("voz") else None
    if not habla and it.get("texto"):
        it["texto"] = redes.quitar_aviso(it["texto"])
    mudo = destino.with_name(destino.stem + "-mudo.mp4")
    cuadros = grabar(nombre, destino)
    if len(cuadros) < 30:
        raise RuntimeError(f"La grabación salió vacía ({len(cuadros)} cuadros)")
    total = montar(cuadros, mudo, minimo=(redes.duracion_wav(habla) + 2.1) if habla else 0)
    sonido = redes.musica(destino.with_suffix(".wav"), total)
    try:
        entradas = ["-i", str(mudo), "-i", str(sonido)] + (["-i", str(habla)] if habla else [])
        mezcla = ("[1:a]volume=0.3[m];[2:a]adelay=600|600,volume=1.6[v];[m][v]amix=inputs=2:duration=first[a]" if habla else "[1:a]volume=0.8[a]")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *entradas, "-filter_complex", mezcla, "-map", "0:v", "-map", "[a]",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", str(destino)], check=True)
    finally:
        for f in (sonido, mudo, habla):
            if f:
                Path(f).unlink(missing_ok=True)
    print(f"[grabar] {destino.name}: {total:.1f} s, {len(cuadros)} cuadros")
    return destino


if __name__ == "__main__":
    nombre, destino = sys.argv[1], Path(sys.argv[2])
    g = GRABACIONES[nombre]
    print(reel({"grabacion": nombre, "guion": g["locucion"], "voz": "--sin-voz" not in sys.argv, "texto": ""}, destino))
