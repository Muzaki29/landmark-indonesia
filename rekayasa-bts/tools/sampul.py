"""Make the link previews (og.jpg, og-en.jpg) and the soft background shown while the 3D map loads (latar.webp).

    python -X utf8 rekayasa-bts/tools/sampul.py      # needs a finished build in dist/
"""

import io
from pathlib import Path

from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

from lihat import FLAGS, ready, serve

PUBLIC = Path(__file__).resolve().parents[1] / "public"

PLATE = """
const s = document.createElement('style');
s.textContent = `.panel,.time,.tools,.toast,.lang,.status,#penanda{display:none!important}
 .top{left:44px!important;right:auto!important;top:auto!important;bottom:44px!important}
 .plate{width:590px!important;padding:24px 32px 18px!important;border-radius:20px!important;box-shadow:inset 0 0 0 6px var(--orange),inset 0 0 0 10px var(--ink),0 10px 40px rgb(0 0 0/.5)!important}
 .plate h1{font-size:43px!important;line-height:1.05!important}.plate p{font-size:24px!important;margin-top:8px}`;
document.head.append(s);
document.querySelector('#tanggal').textContent = document.documentElement.lang === 'id' ? 'Peta 3D: posisi CAT, parkir, dan shuttle' : '3D map: ticket categories, parking, shuttle';
"""


def main():
    server = serve()
    with sync_playwright() as play:
        browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
        page = browser.new_context(viewport={"width": 1200, "height": 630}, locale="id-ID", service_workers="block").new_page()
        for address, name in (("/en#umum", "og-en.jpg"), ("/#umum", "og.jpg")):
            page.goto("about:blank")
            page.goto(f"http://127.0.0.1:{server.server_port}{address}")
            ready(page)
            page.wait_for_timeout(2500)
            page.evaluate(PLATE)
            page.evaluate("""([pos, look]) => window.peta.then(c => { c.flight = null; c.viewer.shift.set(-0.17, 0.06); c.overlay.shuttle.group.visible = false; for (const b of Object.values(c.overlay.segments)) b.group.visible = false;
                c.viewer.camera.position.fromArray(pos); c.viewer.target.fromArray(look); c.viewer.camera.fov = 34; c.viewer.camera.updateProjectionMatrix(); c.controls.update(); c.dirty = true })""", [[-430, 205, 520], [95, 22, -150]])
            page.wait_for_timeout(2500)
            Image.open(io.BytesIO(page.screenshot(type="png"))).convert("RGB").save(PUBLIC / name, quality=86, optimize=True, progressive=True)
        page.evaluate("document.querySelector('.top').style.display = 'none'")
        soft = Image.open(io.BytesIO(page.screenshot(type="png"))).convert("RGB").resize((480, 252), Image.LANCZOS).filter(ImageFilter.GaussianBlur(5))
        soft.save(PUBLIC / "latar.webp", quality=60, method=6)
        browser.close()
    server.shutdown()
    for name in ("og.jpg", "og-en.jpg", "latar.webp"):
        print(name, (PUBLIC / name).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
