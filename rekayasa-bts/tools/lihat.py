"""Open the built page in a real Chrome on the fast graphics card and take pictures.

    python -X utf8 rekayasa-bts/tools/lihat.py out.jpg hp "#tiket" "#jalan/a1" "/en#parkir"
    python -X utf8 rekayasa-bts/tools/lihat.py out.jpg desktop "#tiket/cat1/4@19.5"

An hour after @ moves the timeline. Fails when the page reports an error.
In Git Bash put MSYS_NO_PATHCONV=1 in front, or "/en" turns into a Windows folder.
"""

from __future__ import annotations

import io
import re
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / "dist"
HEADERS = re.findall(r'add_header (\S+) "([^"]+)" always;', (DIST.parent / "deploy/nginx.conf").read_text(encoding="utf8"))
SIZES = {"hp": (390, 760, 2), "kecil": (360, 620, 2), "tablet": (820, 1100, 1), "desktop": (1440, 860, 1), "lebar": (1200, 630, 1)}


class Quiet(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webp": "image/webp"}

    def translate_path(self, path):
        found = Path(super().translate_path(path))
        page = found.with_suffix(".html")
        return str(found if found.exists() else page if page.exists() else DIST / "index.html")

    def end_headers(self):
        for name, value in HEADERS:
            self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        """A browser that leaves a page drops its downloads; that is not a fault."""


def serve():
    server = Server(("127.0.0.1", 0), partial(Quiet, directory=str(DIST)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def until(page, script, limit=15):
    """Wait until an expression or promise in the page says yes. The page forbids eval, which wait_for_function needs."""
    end = time.time() + limit
    while time.time() < end:
        if page.evaluate(script):
            return True
        page.wait_for_timeout(60)
    return False


def ready(page, limit=30):
    assert until(page, "!!document.querySelector('#peta.ready')", limit), "peta tidak terbuka"


FLAGS = ["--force_high_performance_gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--disable-gpu-watchdog"]


def main():
    from PIL import Image
    from playwright.sync_api import sync_playwright

    out, size, *views = sys.argv[1:]
    w, h, dpr = SIZES[size]
    server, begun, shots, notes = serve(), time.time(), [], []
    root = f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as play:
        browser = play.chromium.launch(channel="chrome", headless=True, args=FLAGS)
        context = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, has_touch=dpr > 1, is_mobile=dpr > 1, locale="id-ID", service_workers="block")
        page = context.new_page()
        page.on("console", lambda m: notes.append(m.text[:300]) if m.type == "error" or (m.type == "warning" and "X4122" not in m.text and "Service Worker" not in m.text) else None)
        page.on("pageerror", lambda e: notes.append(str(e)[:400]))
        for view in views:
            address, _, hour = view.partition("@")
            # Leaving first makes every view a fresh visit, also when only the part after # differs.
            page.goto("about:blank")
            page.goto(root + (address if address.startswith("/") else "/" + address))
            ready(page)
            if hour:
                page.evaluate("h => { const g = document.querySelector('#geser'); g.value = h; g.dispatchEvent(new Event('input')) }", hour)
            page.wait_for_timeout(3200)
            shots.append(Image.open(io.BytesIO(page.screenshot(type="jpeg", quality=92))))
            print(view, f"{time.time() - begun:.0f} dtk", flush=True)
        browser.close()
    server.shutdown()
    cols = min(len(shots), 4 if h > w else 2)
    sw, sh = shots[0].size
    sheet = Image.new("RGB", (sw * cols, sh * -(-len(shots) // cols)), "white")
    for i, s in enumerate(shots):
        sheet.paste(s, (i % cols * sw, i // cols * sh))
    sheet.save(out, quality=90)
    for n in dict.fromkeys(notes):
        print("!", n)
    print(f"{out} {time.time() - begun:.0f} dtk")
    sys.exit(1 if notes else 0)


if __name__ == "__main__":
    main()
