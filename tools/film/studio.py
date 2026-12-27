"""A headless Chrome on the fast graphics card, with a small local server for the film page."""

from __future__ import annotations

import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
FILMS = ROOT / "artifacts" / "film"


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def translate_path(self, path):
        clean = urlparse(path).path.lstrip("/")
        folder, rest = (FILMS, clean[5:]) if clean.startswith("data/") else (FILMS / "app", clean or "index.html")
        target = (folder / rest).resolve()
        return str(target if target.is_relative_to(FILMS) else FILMS / "missing")

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.receive(urlparse(self.path).path.lstrip("/"), body)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


class Studio:
    """`receive(name, bytes)` is called for every picture the page posts back."""

    def __init__(self, film, width, height, receive):
        self.query, self.receive = f"film={film}&w={width}&h={height}&capture=1", receive

    def __enter__(self):
        from playwright.sync_api import sync_playwright

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.receive = self.receive
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.play = sync_playwright().start()
        self.browser = self.play.chromium.launch(channel="chrome", headless=True, args=[
            "--force_high_performance_gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--disable-gpu-watchdog",
        ])
        self.page = self.browser.new_page()
        self.errors = []
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type in ("error", "warning") else None)
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.goto(f"http://127.0.0.1:{self.server.server_port}/index.html?{self.query}")
        self.page.wait_for_function("window.film !== undefined", timeout=60000)
        self.info = self.page.evaluate("window.film.then(f => ({ count: f.count, frames: f.frames ?? 0 }))")
        return self

    def call(self, script, arg=None):
        return self.page.evaluate(script, arg)

    def grab(self, name, kind="image/jpeg", quality=0.95):
        """Send what is on the canvas to `receive`."""
        self.page.evaluate(
            """([name, kind, q]) => new Promise((ok, no) => document.querySelector('#view').toBlob(b =>
                fetch('/' + name, { method: 'POST', body: b }).then(ok, no), kind, q))""", [name, kind, quality])

    def __exit__(self, *exc):
        # The pictures are already saved, so a browser that dies while closing is not a failure.
        for close in (self.browser.close, self.play.stop, self.server.shutdown, self.server.server_close):
            try:
                close()
            except Exception as error:
                print("! saat menutup:", str(error)[:120])


def moments(film, times, out, width=540, height=960, samples=8, columns=3):
    """Draw the film at the given seconds and put the pictures on one sheet."""
    import io
    import time

    from PIL import Image

    fps = json.loads((ROOT / "film" / film / "film.json").read_text(encoding="utf8"))["fps"]
    pictures, start = [], time.time()
    with Studio(film, width, height, lambda name, data: pictures.append(Image.open(io.BytesIO(data)).convert("RGB"))) as s:
        print(f"siap {time.time() - start:.0f}s, {s.info}", flush=True)
        for t in times:
            clock = time.time()
            info = s.call("([f, n]) => window.film.then(x => x.draw(f, n))", [round(t * fps), samples])
            s.grab("still")
            print(f"{t:6.2f}s  {time.time() - clock:5.1f}s  {info}", flush=True)
        for e in dict.fromkeys(s.errors):
            lines = [line for line in e.splitlines() if "X4122" not in line and "404" not in line]
            if lines:
                print("!", "\n".join(lines)[:1500])
    columns = min(columns, len(pictures))
    sheet = Image.new("RGB", (width * columns, height * -(-len(pictures) // columns)))
    for i, p in enumerate(pictures):
        sheet.paste(p, ((i % columns) * width, (i // columns) * height))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=92)


if __name__ == "__main__":
    import sys

    # studio.py pgc --audit                              does the camera ever hit something?
    # studio.py pgc 1.5,4,7 sheet.jpg [540x960] [samples] pictures of these seconds
    if sys.argv[2] == "--audit":
        with Studio(sys.argv[1], 54, 96, lambda *_: None) as s:
            found = s.call("window.film.then(x => x.audit())")
        print("\n".join(found) or "PASS: kamera tidak pernah menembus bangunan atau kendaraan")
        sys.exit(1 if found else 0)
    size = [int(v) for v in sys.argv[4].split("x")] if len(sys.argv) > 4 else [540, 960]
    moments(sys.argv[1], [float(v) for v in sys.argv[2].split(",")], sys.argv[3], *size, int(sys.argv[5]) if len(sys.argv) > 5 else 8)
