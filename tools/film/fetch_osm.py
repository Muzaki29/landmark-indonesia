"""Download the map area of a film from OpenStreetMap.

    python -X utf8 tools/film/fetch_osm.py pgc

Reads film/<id>/film.json ("box": south, west, north, east) and writes raw
answers to artifacts/film/<id>/osm/. Files that exist are kept. The public
server is shared, so requests go one at a time and wait as long as it asks.
"""

from __future__ import annotations

import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SERVER = "https://overpass-api.de/api/interpreter"


def layers(south, west, north, east):
    box = f"({south},{west},{north},{east})"
    mid_lat, mid_lon = (south + north) / 2, (west + east) / 2
    tiles = {"sw": (south, west, mid_lat, mid_lon), "se": (south, mid_lon, mid_lat, east), "nw": (mid_lat, west, north, mid_lon), "ne": (mid_lat, mid_lon, north, east)}
    yield "roads", f"(way[highway]{box};way[railway]{box};way[aeroway]{box};way[aerialway]{box};);"
    yield "nature", f"(way[waterway]{box};way[natural=water]{box};relation[natural=water]{box};way[landuse~'grass|cemetery|forest|military|recreation_ground']{box};way[leisure~'park|pitch|garden']{box};relation[leisure=park]{box};);"
    yield "extra", (f"(way[power~'line|minor_line|cable']{box};node[power=tower]{box};nwr[man_made~'mast|tower|communications_tower|water_tower']{box};node[natural=tree]{box};"
                    f"way[natural~'tree_row|wood|scrub']{box};node[highway=traffic_signals]{box};nwr[tourism]{box};nwr[historic]{box};nwr[place~'island|islet']{box};way[man_made~'pier|bridge']{box};);")
    for name, tile in tiles.items():
        part = "({},{},{},{})".format(*tile)
        yield f"buildings_{name}", f"(way[building]{part};relation[building]{part};way['building:part']{part};);"


def fetch(query):
    body = urllib.parse.urlencode({"data": f"[out:json][timeout:60];{query}out body geom qt;"}).encode()
    request = urllib.request.Request(SERVER, data=body, headers={"User-Agent": "osm-film-builder/1.0", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(request, timeout=110) as answer:
        raw = answer.read()
        if answer.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
    data = json.loads(raw)
    if data.get("remark"):
        raise ValueError(data["remark"])
    return raw, len(data["elements"])


def download(film_id):
    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    folder = ROOT / "artifacts" / "film" / film_id / "osm"
    folder.mkdir(parents=True, exist_ok=True)
    for name, query in layers(*film["box"]):
        path = folder / f"{name}.json"
        if path.exists():
            print(f"{name}: sudah ada")
            continue
        for attempt in range(10):
            wait = 30
            try:
                raw, count = fetch(query)
                path.write_bytes(raw)
                print(f"{name}: {count}", flush=True)
                break
            except urllib.error.HTTPError as error:
                wait = int(error.headers.get("Retry-After") or 30)
                print(f"{name}: server sibuk ({error.code}), tunggu {wait} dtk", flush=True)
            except (OSError, ValueError) as error:
                print(f"{name}: {str(error)[:100]}", flush=True)
            time.sleep(min(wait, 90))
        else:
            sys.exit(f"{name} gagal diunduh. Jalankan lagi nanti; yang sudah selesai tidak diulang.")
        time.sleep(4)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    download(sys.argv[1])
