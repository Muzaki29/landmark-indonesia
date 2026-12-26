"""Use the built page the way visitors do and check what it answers.

    python -X utf8 rekayasa-bts/tools/uji.py [bagian ...]     # klik, gbk, kursi, dukung, offline, tanpa3d, sempit; all by default
    python -X utf8 rekayasa-bts/tools/uji.py klik --situs https://rekayasalalulintasbtsarirang.landmarkindonesia.web.id
"""

from __future__ import annotations

import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

from lihat import FLAGS, ready, serve, until

PHONE = dict(viewport={"width": 390, "height": 760}, device_scale_factor=1, has_touch=True, is_mobile=True, locale="id-ID")
results = []


def check(name, ok, seen=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" | terlihat: {str(seen)[:200]}"), flush=True)


def clicks(play, root):
    browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
    context = browser.new_context(**PHONE, service_workers="block")
    page, errors = context.new_page(), []
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.goto(root + "/")
    ready(page)
    text = lambda q: page.inner_text(q)
    page.click("[data-cat=vip]")
    page.click("[data-section=C]")
    way = text(".way")
    check("VIP C masuk lewat Plaza Barat, Pintu Biru", "Plaza Barat" in way and "Pintu Biru" in way, way)
    check("tautan berubah mengikuti pilihan", page.evaluate("location.hash") == "#tiket/vip/C", page.evaluate("location.hash"))
    check("penanda kursi muncul di peta", until(page, "[...document.querySelectorAll('.m-seat.on')].some(e => e.textContent.includes('VIP Package C'))", 5))
    page.click("[data-cat=cat2]")
    page.click("[data-zone='8']")
    ways = page.eval_on_selector_all(".way strong", "l => l.map(e => e.textContent)")
    check("zona 8 punya dua plaza", ways == ["Plaza Timur", "Plaza Utara"], ways)
    check("pintu tribun lantai 4 zona 8", "75–78" in text(".way") or "76–79" in text(".way"), text(".way"))
    page.click("[data-tab=parkir]")
    before = page.evaluate("window.peta.then(c => c.viewer.camera.position.toArray())")
    page.click("[data-item=fx]")
    page.wait_for_timeout(2300)
    after = page.evaluate("window.peta.then(c => c.viewer.camera.position.toArray())")
    check("memilih parkir memindahkan peta", max(abs(a - b) for a, b in zip(before, after)) > 50, (before, after))
    link = page.get_attribute("a.go[aria-label*='FX Sudirman']", "href")
    check("petunjuk arah menuju koordinat FX Sudirman", link == "https://www.google.com/maps/dir/?api=1&destination=-6.2246,106.80374", link)
    page.evaluate("() => { const g = document.querySelector('#geser'); g.value = 14; g.dispatchEvent(new Event('input')) }")
    check("jam 14.00 menyebut akses dibatasi dan shuttle", text("#jam") == "14.00" and text("#berlaku") == "Akses kendaraan ke GBK dibatasi, bus shuttle jalan.", text("#berlaku"))
    page.click("[data-tab=jalan]")
    page.click("[data-item=a1]")
    check("jalur a1 memuat urutan jalan, jarak, dan peringatan", "Panglima Polim" in text(".streets") and "250 m" in text(".streets") and "7,9 km" in text(".sum") and "Asia Afrika" in text(".detail .note"), text(".detail"))
    check("sumber resmi terlihat di atas info jalan", "dishub.jakarta.go.id" in page.get_attribute(".src a", "href") and page.is_visible(".src"), text(".src"))
    drive = page.get_attribute(".detail .open", "href")
    check("di HP jalur dibuka dari posisi pengemudi", "origin=" not in drive and "dir_action=navigate" in drive, drive)
    page.click("[data-lang=en]")
    check("bahasa Inggris menyeluruh", page.evaluate("document.documentElement.lang") == "en" and "Managed roads and detours" in text("#isi") and "Five roads" not in text("#berlaku"), text("#isi")[:80])
    page.focus("#tab-jalan")
    page.keyboard.press("ArrowLeft")
    check("tab bisa dipindah dengan papan ketik", page.evaluate("document.activeElement.id") == "tab-parkir", page.evaluate("document.activeElement.id"))
    page.click("#pegangan")
    page.wait_for_timeout(500)
    check("panel bisa diperbesar", page.evaluate("document.body.classList.contains('big')"))
    page.goto(root + "/en#jalan/b2")
    ready(page)
    check("tautan /en#jalan/b2 langsung membuka jalur b2", page.get_attribute("[data-item=b2]", "aria-pressed") == "true" and "Harmoni to Blok M" in text("#isi"))
    check("baris pilihan terlihat di panel", page.evaluate("(() => { const r = document.querySelector('[data-item=b2]').getBoundingClientRect(), p = document.querySelector('#isi').getBoundingClientRect(); return r.top >= p.top - 1 && r.bottom <= p.bottom + 1 })()"))
    check("tidak ada galat di konsol", not errors, errors)
    browser.close()


def venue(play, root):
    """What is where inside GBK, and the plaza and gates that belong to a ticket."""
    browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
    # Without camera flights every choice is in place at once.
    context = browser.new_context(**PHONE, service_workers="block", reduced_motion="reduce")
    page, errors = context.new_page(), []
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    signs = lambda kind: page.eval_on_selector_all(f".m-{kind}.on", "l => l.map(e => e.textContent)")
    page.goto(root + "/#gbk")
    ready(page)
    page.wait_for_timeout(700)
    rows = page.locator("#isi [data-item]").count()
    check("setiap acara dan layanan punya tanda di peta HP", rows == 12 and len(signs("p")) == rows, signs("p"))
    order = page.eval_on_selector_all("#isi h3", "l => l.map(e => e.textContent)")
    check("promotor, pemerintah, dan komunitas dipisah", order[:3] == ["Dari promotor", "Program pemerintah", "Dari komunitas ARMY"] and "bukan promotor" in page.inner_text("#isi"), order)
    link = page.get_attribute("a.go[aria-label*='Purple Village']", "href")
    check("petunjuk arah menuju Purple Village", link == "https://www.google.com/maps/dir/?api=1&destination=-6.22198,106.80752", link)
    hidden = {}
    for item in page.eval_on_selector_all("#isi [data-item]", "l => l.map(e => e.dataset.item)"):
        page.click(f"[data-item={item}]")
        page.wait_for_timeout(300)
        lost = page.evaluate(f"window.peta.then(c => c.labels.marks.filter(m => m.id.startsWith('{item}-') && !m.on).map(m => m.html.replace(/<[^>]+>/g, '')))")
        if lost:
            hidden[item] = lost
    check("semua titik dari setiap pilihan terlihat di peta HP", not hidden, hidden)
    page.click("[data-item=army-zone]")
    page.wait_for_timeout(300)
    row = page.locator("#isi li", has=page.locator("[data-item=army-zone]"))
    check("ARMY Zone menyebut syarat dan jalan masuknya, tanpa tombol arah", "Weverse" in row.inner_text() and "Masuk dulu lewat plaza" in row.inner_text() and row.locator("a.go").count() == 0, row.inner_text())
    check("ARMY Zone bernama di peta", "ARMY Zone" in signs("p"), signs("p"))
    page.click("[data-item=handbanner]")
    page.wait_for_timeout(300)
    points = ["Patung Bung Karno", "Parkir panjat tebing", "Halte Lapangan ABC", "Parkir Plaza Timur", "Halte Parkir Sentosa", "Halte depan Baseball"]
    check("keenam titik handbanner terlihat", all(p in signs("p") for p in points) and page.evaluate("location.hash") == "#gbk/handbanner", signs("p"))
    page.locator(".m-p.on button", has_text="Patung Bung Karno").click()
    check("menekan tanda di peta memilih acaranya", page.get_attribute("[data-item=handbanner]", "aria-pressed") == "false", page.evaluate("location.hash"))
    page.goto("about:blank")
    page.goto(root + "/#tiket/cat2/12")
    ready(page)
    page.wait_for_timeout(700)
    check("tiket zona 12: Plaza Barat gate A dan Pintu 1, 2, 11 terlihat di peta", "Plaza BaratA" in signs("plaza") and {"Pintu 1", "Pintu 2", "Pintu 11"} <= set(signs("gate")), (signs("plaza"), signs("gate")))
    check("panel menyebut pintu dan gate yang sama", "1, 2, dan 11" in page.inner_text(".way") and "Gate stadion" in page.inner_text(".way") and "Pintu Kuning bukan jalan masuk" in page.inner_text("#isi"), page.inner_text(".way"))
    page.goto("about:blank")
    page.goto(root + "/en#gbk/merchandise")
    ready(page)
    check("tautan Inggris langsung membuka merchandise", "What is where inside GBK" in page.inner_text("#isi") and page.get_attribute("[data-item=merchandise]", "aria-pressed") == "true", page.inner_text("#isi")[:80])
    wide = browser.new_context(viewport={"width": 1440, "height": 860}, locale="id-ID", service_workers="block", reduced_motion="reduce").new_page()
    wide.goto(root + "/#gbk")
    ready(wide)
    wide.wait_for_timeout(700)
    named = wide.eval_on_selector_all(".m-p.on:not(.bare) em", "l => l.map(e => e.textContent)")
    check("di laptop ARMY Zone, merchandise, dan keempat plaza bernama", {"ARMY Zone", "Merchandise resmi"} <= set(named) and wide.locator(".m-plaza.on").count() == 4, named)
    check("tidak ada galat di konsol", not errors, errors)
    browser.close()


def seats(play, root):
    """The view from a seat: in, around, to another category, and back to the map."""
    browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
    camera = "window.peta.then(c => ({ at: c.viewer.camera.position.toArray(), yaw: c.viewer.camera.rotation.y, fov: c.viewer.camera.fov, seated: c.seated }))"
    seated = "window.peta.then(c => c.seated && !document.querySelector('#peta.blink'))"
    context = browser.new_context(**PHONE, service_workers="block")
    page, errors = context.new_page(), []
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.goto(root + "/#tiket/cat1/4")
    ready(page)
    hour = page.inner_text("#jam")
    page.click("#isi [data-seat=kursi]")
    until(page, seated, 15)
    page.wait_for_timeout(500)
    bar = page.inner_text("#kursi")
    check("bilah menyebut kursi dan jaraknya", "CAT 1, zona 4" in bar and "m ke tengah panggung" in bar, bar)
    check("tautan menunjuk ke kursi", page.evaluate("location.hash") == "#tiket/cat1/4/kursi", page.evaluate("location.hash"))
    first = page.evaluate(camera)
    check("mata berada di tribun lantai 2", 10 < first["at"][1] < 16 and 85 < (first["at"][0] ** 2 + first["at"][2] ** 2) ** .5 < 125, first)
    check("jam pindah ke waktu konser", page.evaluate("document.querySelector('#geser').value") >= "19", page.evaluate("document.querySelector('#geser').value"))
    page.mouse.move(120, 330); page.mouse.down(); page.mouse.move(260, 330, steps=6); page.mouse.up()
    page.wait_for_timeout(500)
    turned = page.evaluate(camera)
    check("menggeser membuat pandangan menoleh, tidak berpindah", abs(turned["yaw"] - first["yaw"]) > .1 and turned["at"] == first["at"], turned)
    page.click("#pulang")
    page.wait_for_timeout(300)
    check("tombol hadap ke panggung mengembalikan arah", abs(page.evaluate(camera)["yaw"] - first["yaw"]) < .01)
    page.click("[data-cat=cat3]")
    until(page, "window.peta.then(c => c.viewer.camera.position.y > 22)", 8)
    check("pindah ke CAT 3 tetap dari kursi, lebih tinggi", "CAT 3, zona 4" in page.inner_text("#kursi") and page.evaluate("location.hash") == "#tiket/cat3/4/kursi", page.inner_text("#kursi"))
    page.click("#kursi [data-seat=peta]")
    until(page, "window.peta.then(c => !c.seated && c.viewer.camera.position.y > 250)", 8)
    check("kembali ke peta, pilihan tiket dan jam tetap", page.evaluate("location.hash") == "#tiket/cat3/4" and page.inner_text("#jam") == hour and page.is_hidden("#kursi") and page.is_visible(".time"), (page.evaluate("location.hash"), page.inner_text("#jam"), hour))
    page.click("#isi [data-seat=kursi]")
    page.wait_for_timeout(350)
    page.click("#kursi [data-seat=peta]")
    page.wait_for_timeout(1800)
    check("batal sebelum kamera sampai: kembali utuh ke peta", page.evaluate("window.peta.then(c => !c.seated && c.viewer.camera.position.y > 250 && !document.querySelector('#peta.blink'))") and page.is_hidden("#kursi"))
    page.click("#isi [data-seat=kursi]")
    until(page, seated)
    page.click("[data-cat=cat2]")
    page.wait_for_timeout(500)
    page.go_back()
    back = until(page, "window.peta.then(c => !c.seated && c.viewer.camera.position.y > 250)", 8)
    check("tombol mundur HP kembali ke peta dengan kategori terakhir", back and page.is_hidden("#kursi") and page.evaluate("location.hash") == "#tiket/cat2/4", page.evaluate("location.hash"))
    page.goto("about:blank")
    page.goto(root + "/en#tiket/vip/B/kursi")
    ready(page)
    until(page, seated, 15)
    check("tautan langsung membuka kursi VIP B dalam bahasa Inggris", "VIP Package B" in page.inner_text("#kursi") and "centre stage" in page.inner_text("#kursi"), page.inner_text("#kursi"))
    page.click("[data-tab=parkir]")
    until(page, "window.peta.then(c => !c.seated)", 8)
    check("pindah tab menutup pandangan kursi", page.is_hidden("#kursi") and page.evaluate("location.hash") == "#parkir", page.evaluate("location.hash"))
    check("tidak ada galat di konsol", not errors, errors)
    context.close()

    # Nothing covers anything else, at every size and in both languages.
    for language, start in (("Indonesia", "/#tiket/tribune/12/kursi"), ("Inggris", "/en#tiket/tribune/12/kursi")):
        page = browser.new_context(viewport={"width": 390, "height": 760}, locale="id-ID", service_workers="block").new_page()
        page.goto(root + start)
        ready(page)
        until(page, seated)
        for w, h in ((320, 568), (360, 640), (390, 760), (430, 932), (740, 360), (768, 1024), (1024, 700), (1440, 860)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(400)
            bad = page.evaluate("""() => { const r = q => document.querySelector(q).getBoundingClientRect(), out = [], b = r('#kursi'), p = r('.plate'), k = r('.panel'), t = r('.tools'), tip = document.querySelector('#dukung');
              if (b.right > innerWidth || b.left < 0) out.push('bilah keluar layar'); if (b.height > 62) out.push('bilah terlalu tinggi ' + Math.round(b.height)); if (b.top < p.bottom && b.left < p.right) out.push('bilah menimpa judul');
              const room = (k.height ? k.top : innerHeight) - b.bottom; if (innerWidth < 900 && room < 190) out.push('pandangan sempit ' + Math.round(room)); if (t.top < b.bottom && t.left < b.right) out.push('tombol menimpa bilah');
              const was = tip.hidden; tip.hidden = false; tip.getAnimations().forEach(a => a.finish()); const c = r('#dukung'); tip.hidden = was;
              for (const [name, o] of [['bilah', b], ['panel', k], ['tombol', t], ['jam', r('.time')]]) if (o.width && c.left < o.right && o.left < c.right && c.top < o.bottom && o.top < c.bottom) out.push('kartu Saweria menimpa ' + name);
              if (document.documentElement.scrollWidth > innerWidth) out.push('halaman melebar'); return out }""")
            check(f"tata letak kursi {w}×{h} {language}", not bad, bad)
        page.context.close()
    browser.close()


def support(play, root):
    """The Saweria card: late, once a day, never over the controls."""
    browser = play.chromium.launch(channel="chrome", headless=True, args=["--disable-3d-apis"])
    for size, w, h, start in (("HP", 390, 760, "/#jalan/a1"), ("HP kecil", 360, 640, "/#jalan/a1"), ("HP kecil Inggris", 360, 640, "/en#jalan/a1"), ("desktop", 1440, 860, "/#jalan/a1")):
        context = browser.new_context(viewport={"width": w, "height": h}, locale="id-ID", has_touch=w < 900, service_workers="block")
        page = context.new_page()
        page.clock.install()
        page.goto(root + start)
        page.clock.run_for(12000)
        check(f"{size}: belum muncul setelah 12 detik", not page.is_visible("#dukung"))
        page.click("[data-tab=parkir]")
        page.clock.run_for(14000)
        check(f"{size}: muncul setelah 20 detik", page.is_visible("#dukung") and "Saweria" in page.inner_text("#dukung"))
        page.wait_for_timeout(450)
        over = page.evaluate("""() => { const c = document.querySelector('#dukung').getBoundingClientRect(), out = [];
          for (const q of ['.time', '.panel', '.tools', '.plate', '.status']) { const r = document.querySelector(q).getBoundingClientRect(); if (r.width && c.left < r.right && r.left < c.right && c.top < r.bottom && r.top < c.bottom) out.push(q) }
          if (c.left < 0 || c.right > innerWidth || c.top < 0) out.push('keluar layar'); return out }""")
        check(f"{size}: tidak menutupi kendali", not over, over)
        check(f"{size}: tidak merebut fokus", page.evaluate("!document.querySelector('#dukung').contains(document.activeElement)"))
        page.click("#nanti")
        page.reload()
        page.clock.run_for(40000)
        check(f"{size}: tidak muncul lagi di hari yang sama", not page.is_visible("#dukung"))
        link = page.get_attribute(".give a", "href")
        check(f"{size}: baris dukungan tetap ada di panel", link == "https://saweria.co/muzakiabdullah", link)
        context.close()
    browser.close()


def offline(play, root):
    browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
    context = browser.new_context(**PHONE)
    page = context.new_page()
    page.goto(root + "/")
    ready(page)
    page.evaluate("navigator.serviceWorker.ready.then(() => 1)")
    # The first visit fills the store on its second load, once the worker is in charge.
    page.reload()
    ready(page)
    page.wait_for_timeout(1500)
    context.set_offline(True)
    page.reload()
    ready(page)
    check("terbuka lengkap tanpa sinyal", "Posisi CAT" in page.inner_text("#isi") and page.evaluate("window.peta.then(c => c !== null)"))
    browser.close()


def without_3d(play, root):
    browser = play.chromium.launch(channel="chrome", headless=True, args=["--disable-3d-apis"])
    page = browser.new_context(**PHONE, service_workers="block").new_page()
    page.goto(root + "/")
    until(page, "document.querySelector('#kabar').textContent.includes('tidak bisa dibuka')", 20)
    page.click("[data-cat=cat1]")
    page.click("[data-zone='1']")
    check("tanpa WebGL panel tetap menjawab", "Plaza Barat" in page.inner_text(".way"))
    browser.close()


def narrow(play, root):
    browser = play.chromium.launch(channel="chrome", headless=True, args=["--disable-3d-apis"])
    for w, h, start in ((w, h, s) for w, h in ((320, 568), (360, 640), (768, 1024), (1024, 700), (1440, 860)) for s in ("/#parkir", "/#gbk/handbanner", "/en#gbk/bomb-cover")):
        page = browser.new_context(viewport={"width": w, "height": h}, locale="id-ID", service_workers="block").new_page()
        page.goto(root + start)
        page.wait_for_timeout(500)
        bad = page.evaluate("""() => { const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('halaman melebar');
          for (const e of document.querySelectorAll('#isi *, #tab *, .plate *, .time *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 12 || r.left < -12)) out.push(e.className || e.tagName) }
          for (const b of document.querySelectorAll('#tab button, .row, .go, .tools button, .grip')) { const r = b.getBoundingClientRect(); if (r.width && Math.min(r.width, r.height) < 24) out.push('kecil: ' + (b.id || b.className)) }
          for (const b of document.querySelectorAll('#tab button')) if (b.scrollWidth > b.clientWidth) out.push('nama tab terpotong: ' + b.textContent)
          const t = document.querySelector('.time').getBoundingClientRect(), p = document.querySelector('.top').getBoundingClientRect(); if (innerWidth < 900 && t.top - p.bottom < 90) out.push('peta tertutup ' + Math.round(t.top - p.bottom)); return [...new Set(out)] }""")
        check(f"tata letak {w}×{h} {start}", not bad, bad)
        page.context.close()
    browser.close()


def answer(url):
    """Status and headers, without following a redirect."""
    class Stay(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None
    try:
        r = urllib.request.build_opener(Stay).open(url, timeout=15)
    except urllib.error.HTTPError as e:
        r = e
    return r.status, r.headers


def secure(play, root):
    """What an attacker tries first: planted links, planted code, this page inside another one, files that must stay closed."""
    rules = {"Content-Security-Policy": "frame-ancestors 'none'", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Strict-Transport-Security": "max-age=31536000", "Cross-Origin-Opener-Policy": "same-origin"}
    bare = [f"{p} {k}" for p in ("/", "/en", "/sw.js", "/data/rencana.json", "/assets/tidak-ada.js") for h in [answer(root + p)[1]] for k, v in rules.items() if v not in (h.get(k) or "")]
    check("setiap jawaban server membawa aturan keamanan", not bare, bare)
    if root.startswith("https"):
        wrong = {p: s for p in ("/.env", "/.git/config", "/wp-login.php", "/package.json", "/backup.zip", "/assets/", "/data/", "/en.html.bak") for s in [answer(root + p)[0]] if s != 404}
        check("berkas tersembunyi dan halaman program lain dijawab tidak ada", not wrong, wrong)
        check("versi server tidak disebut", answer(root + "/")[1]["Server"] == "nginx", answer(root + "/")[1]["Server"])
        status, headers = answer(root.replace("https", "http", 1) + "/en")
        check("alamat http dialihkan ke https", status == 301 and headers["Location"] == root + "/en", (status, headers["Location"]))
    browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
    context = browser.new_context(**PHONE)
    page, errors = context.new_page(), []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    bad = "<img src=x onerror=window.kena=1>"
    for link, tab in ((f"/#gbk/{bad}", "gbk"), (f"/en?mutu={bad}#{bad}", "tiket"), ("/?mutu=constructor#parkir/__proto__", "parkir"), ("//contoh.test/x#jalan/a1", "jalan")):
        page.goto("about:blank")
        page.goto(root + link)
        ready(page)
        page.click("[data-tab=antar]")
        page.click(f"[data-tab={tab}]")
        seen = page.evaluate("[window.kena ?? 0, document.querySelectorAll('#isi img, #isi script').length, document.querySelector('[data-tab][aria-selected=true]').dataset.tab, location.origin]")
        check(f"tautan jebakan tidak berbuat apa-apa: {link[:34]}", seen == [0, 0, tab, root] and not errors, (seen, errors))
    # Even if someone got code into the page, it may not run and may not send anything away.
    ran = page.evaluate("""async () => { window.kena = []
      const put = (tag, more) => document.body.append(Object.assign(document.createElement(tag), more))
      put('div', { innerHTML: '<img src="/tidak-ada.png" onerror="kena.push(1)">' })
      put('script', { textContent: 'kena.push(2)' })
      put('script', { src: 'data:text/javascript,kena.push(3)' })
      put('iframe', { srcdoc: '<script>parent.kena.push(4)</script>' })
      await fetch('https://example.com/?data=1', { mode: 'no-cors' }).then(() => kena.push(5), () => 0)
      await new Promise((r) => setTimeout(r, 700))
      return kena }""")
    check("kode selundupan tidak jalan dan tidak bisa mengirim data", ran == [], ran)
    # The second visit goes through the worker, which must be allowed to fetch the font as well.
    page.goto(root + "/")
    page.evaluate("navigator.serviceWorker.ready.then(() => 1)")
    page.reload()
    ready(page)
    check("huruf tetap termuat pada kunjungan kedua", until(page, "document.fonts.ready.then(() => !!navigator.serviceWorker.controller && [...document.fonts].some(f => f.family.includes('Overpass') && f.status === 'loaded'))"), page.evaluate("[...document.fonts].map(f => f.family + ' ' + f.status).slice(0, 4)"))
    frame = context.new_page()
    frame.set_content(f'<iframe src="{root}/" width="380" height="700"></iframe>')
    frame.wait_for_timeout(2500)
    inside = [f.url for f in frame.frames[1:]]
    check("situs lain tidak bisa membingkai halaman ini", all(not u.startswith(root) for u in inside), inside)
    browser.close()


PARTS = {"klik": clicks, "gbk": venue, "kursi": seats, "dukung": support, "offline": offline, "tanpa3d": without_3d, "sempit": narrow, "aman": secure}

if __name__ == "__main__":
    args = sys.argv[1:]
    site = args.pop(args.index("--situs") + 1) if "--situs" in args else None
    args = [a for a in args if a != "--situs"]
    server = None if site else serve()
    root = site or f"http://127.0.0.1:{server.server_port}"
    begun = time.time()
    with sync_playwright() as play:
        for name in args or PARTS:
            PARTS[name](play, root)
    if server:
        server.shutdown()
    print(f"{sum(results)}/{len(results)} lulus, {time.time() - begun:.0f} dtk")
    sys.exit(0 if all(results) else 1)
