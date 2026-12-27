"""Download the free photo surfaces, skies and leaves a film uses.

    python -X utf8 tools/film/fetch_assets.py tmii --list    only show names and sizes
    python -X utf8 tools/film/fetch_assets.py tmii           download what is missing

Reads film/<id>/assets.json and writes artifacts/film/<id>/aset/. Everything on
the list is CC0. Files are checked against the size or checksum the source
publishes, one request at a time.
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AGENT = {"User-Agent": "osm-film-builder/1.0"}


def get(url, tries=6):
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=120) as answer:
                return answer.read()
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
            time.sleep(min(90, int(error.headers.get("Retry-After") or 5 * (attempt + 1))))
        except OSError:
            if attempt == tries - 1:
                raise
            time.sleep(5 * (attempt + 1))


def plan(film_id):
    """Every file as (group, path below aset/, url, bytes, md5 or None)."""
    want = json.loads((ROOT / "film" / film_id / "assets.json").read_text(encoding="utf8"))
    files = lambda name: json.loads(get(f"https://api.polyhaven.com/files/{name}"))
    out = []
    for name in want["skies"]["items"]:
        d = files(name)
        h = d["hdri"][want["skies"]["take"]["hdr"]]["hdr"]
        out.append(("langit", f"langit/{name}.hdr", h["url"], h["size"], h.get("md5")))
        if want["skies"]["take"].get("picture"):
            t = d["tonemapped"]
            out.append(("langit", f"langit/{name}.jpg", t["url"], t["size"], t.get("md5")))
    for name, size in want["surfaces"]["items"].items():
        d = files(name)
        for kind in want["surfaces"]["take"]:
            f = d[kind][size]["jpg"]
            out.append(("permukaan", f"permukaan/{name}_{kind.lower()}.jpg", f["url"], f["size"], f.get("md5")))
    for name in want["plants"]["items"]:
        g = files(name)["gltf"][want["plants"]["take"]]["gltf"]
        out.append(("tanaman", f"tanaman/{name}/{name}.gltf", g["url"], g["size"], g.get("md5")))
        for path, f in g["include"].items():
            out.append(("tanaman", f"tanaman/{name}/{path}", f["url"], f["size"], f.get("md5")))
    for name, kind in want["leaves"]["items"].items():
        d = json.loads(get(f"https://ambientcg.com/api/v2/full_json?id={name}&include=downloadData"))["foundAssets"][0]
        z = next(f for f in d["downloadFolders"]["default"]["downloadFiletypeCategories"]["zip"]["downloads"] if f["attribute"] == kind)
        out.append(("daun", f"daun/{name}", z["downloadLink"], z["size"], None))
    return out


def main(film_id, only_list):
    home = ROOT / "artifacts" / "film" / film_id / "aset"
    files = plan(film_id)
    groups = {}
    for group, path, _, size, _ in files:
        n, total = groups.get(group, (0, 0))
        groups[group] = (n + 1, total + size)
        if only_list:
            print(f"  {path:70s} {size / 1e6:7.2f} MB")
    for group, (n, total) in groups.items():
        print(f"{group}: {n} berkas, {total / 1e6:.0f} MB")
    print(f"total {sum(t for _, t in groups.values()) / 1e6:.0f} MB")
    if only_list:
        return
    for group, path, url, size, md5 in files:
        target = home / path
        if not target.resolve().is_relative_to(home.resolve()):
            sys.exit(f"alamat berkas tidak wajar: {path}")
        if target.exists():
            continue
        body = get(url)
        if len(body) != size or md5 and hashlib.md5(body).hexdigest() != md5:
            sys.exit(f"{path}: isi berkas tidak cocok dengan yang diumumkan sumbernya")
        if group == "daun":  # a zip with the photo, its cut-out and its surface relief
            with zipfile.ZipFile(io.BytesIO(body)) as z:
                for item in z.infolist():
                    name = Path(item.filename).name
                    if name.lower().endswith((".jpg", ".png")) and "DX" not in name:
                        target.mkdir(parents=True, exist_ok=True)
                        (target / name).write_bytes(z.read(item))
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(body)
        print("ok", path, flush=True)
        time.sleep(0.5)
    # The page reads this list and draws its own stand-in for every surface that is not on it.
    have = sorted(p.relative_to(home).as_posix() for p in home.rglob("*") if p.is_file() and p.name != "daftar.json")
    (home / "daftar.json").write_text(json.dumps(have), encoding="utf8")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], "--list" in sys.argv)
