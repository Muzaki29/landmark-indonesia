"""Pictures for the Instagram carousel and the Threads post, taken from the 3D map itself (1080 x 1350).

    python -X utf8 rekayasa-bts/tools/postingan.py [nomor ...]      # needs a finished build in dist/

Writes artifacts/film/bts-gbk/postingan/slide-1.jpg ... slide-7.jpg
"""

import base64
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

from lihat import FLAGS, ready, serve

OUT = Path(__file__).resolve().parents[2] / "artifacts" / "film" / "bts-gbk" / "postingan"
ADDRESS = "rekayasalalulintasbtsarirang.landmarkindonesia.web.id"

STYLE = """
.panel,.time,.tools,.toast,.top{display:none!important}
#kartu{position:fixed;inset:0;z-index:20;font-family:Overpass,sans-serif;color:var(--ink)}
#kartu .papan{position:absolute;left:18px;right:18px;top:18px;background:var(--orange);border-radius:14px;padding:15px 17px 11px;display:flex;gap:12px;align-items:center;box-shadow:inset 0 0 0 3px var(--orange),inset 0 0 0 5.5px var(--ink),0 6px 22px rgb(0 0 0/.4)}
#kartu .papan b{flex:none;width:44px;height:44px;border-radius:9px;background:var(--ink);color:#fff;display:grid;place-items:center;font-size:27px;font-weight:800;padding-top:3px}
#kartu h2{font-size:27px;line-height:1.08;font-weight:800;letter-spacing:-.015em}
#kartu .bawah{position:absolute;left:18px;right:18px;bottom:38px;background:#fff;border-radius:12px;padding:12px 16px 9px;font-size:17px;line-height:1.35;box-shadow:0 6px 22px rgb(0 0 0/.35)}
#kartu .bawah strong{font-weight:800}
#kartu .bawah li{display:flex;gap:10px;padding:3px 0}
#kartu .bawah li b{font-weight:800;flex:none;min-width:74px}
#kartu .alamat{position:absolute;left:0;right:0;bottom:13px;text-align:center;color:#fff;font-size:12.5px;font-weight:600;text-shadow:0 0 5px #000,0 0 2px #000}
#kartu .plaza{position:absolute;inset:112px 18px 40px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
#kartu .plaza div{background:var(--yellow);border-radius:13px;padding:15px 15px 10px;box-shadow:inset 0 0 0 3px var(--yellow),inset 0 0 0 5px var(--ink)}
#kartu .plaza h3{margin:0;font-size:22px;line-height:1.05}
#kartu .plaza p{font-size:17px;line-height:1.3;margin-top:7px}
#kartu .plaza p:first-of-type{font-weight:800;margin-top:3px}
#kartu .judul{position:absolute;left:20px;right:20px;bottom:44px;background:var(--orange);border-radius:18px;padding:24px 24px 17px;box-shadow:inset 0 0 0 4px var(--orange),inset 0 0 0 7px var(--ink),0 10px 34px rgb(0 0 0/.5)}
#kartu .judul h2{font-size:43px;line-height:1.02}
#kartu .judul p{font-size:21px;font-weight:600;margin-top:9px;line-height:1.2}
#kartu .hp{position:absolute;right:20px;top:20px;width:212px;border-radius:26px;border:7px solid #0c0e12;box-shadow:0 14px 40px rgb(0 0 0/.55);display:block}
.mark{font-size:14px}
"""

# view, ticket, item, hour, free area of the picture (left, top, right, bottom), what is written over it
SLIDES = {
    1: dict(tab="umum", hour=19.5, camera=([-330, 235, 470], [20, 8, -20]), shift=(0.0, 0.17), hide=True, html="""<div class="judul"><h2>Nonton BTS di GBK? Cek 5 hal ini dulu</h2><p>26, 27, dan 29 Desember 2026</p></div>"""),
    2: dict(tab="tiket", hour=15.5, area=(4, 104, 428, 418), html="""<div class="papan"><b>1</b><h2>Posisi CAT di tiketmu</h2></div>
        <div class="bawah"><strong>VIP dan Platinum Floor</strong> di lapangan. <strong>CAT 1</strong> di tribun lantai 2, <strong>CAT 2 dan 3</strong> di lantai 4.</div>"""),
    3: dict(tab="umum", hour=17.3, camera=([-520, 330, 560], [20, 0, 0]), shift=(0, 0), hide=True, dim=0.5, html="""<div class="papan"><b>2</b><h2>Plaza masuknya beda-beda</h2></div><div class="plaza">
        <div><h3>Plaza Barat</h3><p>Pintu 1 dan 2</p><p>VIP B, C</p><p>Platinum Floor B, C</p><p>Zona 11, 12, 1, 2</p></div>
        <div><h3>Plaza Utara</h3><p>Pintu 10</p><p>Platinum Floor B, C</p><p>Zona 8, 9, 10, 11</p></div>
        <div><h3>Plaza Tenggara</h3><p>Pintu 5 dan 6</p><p>VIP A, D</p><p>Zona 2, 3, 4, 5</p></div>
        <div><h3>Plaza Timur</h3><p>Pintu 7</p><p>Platinum Floor A, D</p><p>Zona 5, 6, 7, 8</p></div></div>"""),
    4: dict(tab="jalan", hour=19.25, area=(6, 104, 426, 408), html="""<div class="papan"><b>3</b><h2>Lima ruas ini diatur</h2></div>
        <div class="bawah"><ul><li><b>19.00</b><span>sampai 21.30, sesuai keadaan di lapangan</span></li><li><b>05.00</b><span>sampai 22.00 akses kendaraan ke GBK dibatasi</span></li></ul></div>"""),
    5: dict(tab="parkir", hour=10, area=(6, 104, 426, 398), html="""<div class="papan"><b>4</b><h2>Parkir di titik resmi</h2></div>
        <div class="bawah">Ada 19 titik. Yang dekat stadion paling besar: <strong>Pacific Place</strong>, 1.914 mobil dan 2.121 motor. Angka ini daya tampung, bukan sisa tempat.</div>"""),
    6: dict(tab="umum", hour=21.75, area=(6, 104, 426, 366), html="""<div class="papan"><b>5</b><h2>Pulang lewat pintu ini</h2></div>
        <div class="bawah"><ul><li><b>Pintu 7</b><span>MRT Istora Mandiri, arah Bundaran HI</span></li><li><b>Pintu 5</b><span>MRT Senayan Mastercard, arah Lebak Bulus</span></li><li><b>7 dan 10</b><span>Bus shuttle, jalan sampai 01.00</span></li></ul></div>"""),
    7: dict(tab="umum", hour=17.7, camera=([-560, 250, 560], [60, 20, -60]), shift=(0.13, 0.05), hide=True, phone=True, html="""<img class="hp" src="PHONE"><div class="judul" style="right:120px;padding:20px 20px 14px"><h2 style="font-size:31px">Semuanya ada di peta 3D ini</h2><p style="font-size:18px">Link di bio. Simpan, lalu kirim ke teman nontonmu.</p></div>"""),
}

SHOW = """([s, style]) => window.peta.then(async c => {
  if (!document.querySelector('#gaya')) { const e = document.createElement('style'); e.id = 'gaya'; e.textContent = style; document.head.append(e); const k = document.createElement('div'); k.id = 'kartu'; document.body.append(k) }
  const W = innerWidth, H = innerHeight, [l, t, r, b] = s.area ?? [0, 0, W, H];
  document.querySelector('#kartu').innerHTML = (s.dim ? `<div style="position:absolute;inset:0;background:rgb(12 14 22/${s.dim})"></div>` : '') + s.html + `<div class="alamat">${s.address}</div>`;
  document.querySelector('#penanda').style.display = s.hide ? 'none' : '';
  c.free = new DOMRect(l, t, r - l, b - t);
  c.viewer.shift.set(s.shift ? -s.shift[0] : 0.5 - (l + r) / 2 / W, s.shift ? s.shift[1] : 0.5 - (t + b) / 2 / H);
  c.show({ tab: s.tab, lang: 'id' }, false); c.setHour(s.hour); c.flight = null;
  if (s.camera) { c.viewer.camera.fov = 36; c.viewer.camera.position.fromArray(s.camera[0]); c.viewer.target.fromArray(s.camera[1]); c.viewer.camera.updateProjectionMatrix(); c.controls.update(); c.overlay.shuttle.group.visible = false; for (const g of Object.values(c.overlay.segments)) g.group.visible = false }
  else c.put(c.pose());
  c.dirty = true })"""


def main():
    wanted = [int(a) for a in sys.argv[1:]] or list(SLIDES)
    OUT.mkdir(parents=True, exist_ok=True)
    server = serve()
    root = f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as play:
        browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
        phone = ""
        if 7 in wanted:
            page = browser.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="id-ID", service_workers="block").new_page()
            page.goto(root + "/?mutu=tinggi#tiket/cat1/4")
            ready(page)
            page.wait_for_timeout(3000)
            phone = "data:image/png;base64," + base64.b64encode(page.screenshot(type="png")).decode()
            page.close()
        page = browser.new_context(viewport={"width": 432, "height": 540}, device_scale_factor=2.5, locale="id-ID", service_workers="block").new_page()
        page.goto(root + "/?mutu=tinggi#umum")
        ready(page)
        page.wait_for_timeout(2500)
        for n in wanted:
            slide = {**SLIDES[n], "address": ADDRESS}
            slide["html"] = slide["html"].replace("PHONE", phone)
            page.evaluate(SHOW, [slide, STYLE])
            page.wait_for_timeout(2600)
            picture = Image.open(io.BytesIO(page.screenshot(type="png"))).convert("RGB")
            assert picture.size == (1080, 1350), picture.size
            picture.save(OUT / f"slide-{n}.jpg", quality=92, optimize=True)
            print(f"slide-{n}.jpg {(OUT / f'slide-{n}.jpg').stat().st_size // 1024} KB", flush=True)
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
