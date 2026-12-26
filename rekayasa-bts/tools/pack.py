"""Pack the GBK city and the official traffic plan into files a phone can load.

    python -X utf8 tools/film/fetch_osm.py bts-gbk
    python -X utf8 tools/film/build_city.py bts-gbk
    python -X utf8 rekayasa-bts/tools/pack.py

Reads  artifacts/film/bts-gbk/ (city.json, ground.png, osm/wide.json, osm/luar/)
Writes rekayasa-bts/public/data/{kota.bin,luar.bin,tanah.webp,rencana.json} and rekayasa-bts/src/jalur.json
`pack.py jalur` only does the routes, for when the street lists in event.ts change, and `pack.py kaki` only the walks inside GBK.

Positions are whole quarter-metres from the stadium: x east, z south.
"""

from __future__ import annotations

import heapq
import json
import math
import re
import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools" / "film")]
from build_city import ROAD, number, tidy  # noqa: E402
from routes import Network  # noqa: E402

HOME = ROOT / "artifacts" / "film" / "bts-gbk"
OUT = HERE.parent / "public" / "data"
UNIT, TILE, FAR_TILE = 0.25, 400.0, 1000.0
LAT0, LON0 = json.loads((ROOT / "film" / "bts-gbk" / "film.json").read_text(encoding="utf8"))["origin"]
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110574

metres = lambda lat, lon: ((lon - LON0) * KX, (lat - LAT0) * KY)
to_m = lambda p: metres(p["lat"], p["lon"])
q = lambda v: max(-32767, min(32767, int(round(v / UNIT))))


def write_bin(path, sections, info=None):
    """Little-endian file: length of a JSON header, the header, then every array on a 4-byte boundary."""
    head, body, at = {"info": info or {}}, [], 0
    for name, array in sections.items():
        raw = np.ascontiguousarray(array).tobytes()
        head[name] = [str(array.dtype), at, int(array.size)]
        raw += b"\0" * (-len(raw) % 4)
        body.append(raw)
        at += len(raw)
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<I", len(text)) + text + b"".join(body))
    print(f"{path.relative_to(ROOT)}: {path.stat().st_size / 1e3:.0f} KB")


def tiled(rows, x, y, then=None, tile=TILE):
    """Sort rows into square map tiles, inside a tile by `then`. Returns the order and [tile x, tile y, first, count] per tile."""
    tx, ty = np.floor(np.asarray(x) / tile).astype(int), np.floor(np.asarray(y) / tile).astype(int)
    order = np.lexsort((np.asarray(x) if then is None else then, tx, ty))
    table, start = [], 0
    keys = np.stack([tx[order], ty[order]], 1)
    for i in range(1, len(order) + 1):
        if i == len(order) or (keys[i] != keys[start]).any():
            table += [int(keys[start][0]), int(keys[start][1]), start, i - start]
            start = i
    return order, np.array(table, "int32")


def house_rows(boxes, tile=TILE):
    """One 12-byte record per pitched-roof house: x, z, height, half length, half width, turn, kind, seed."""
    b = np.asarray(boxes, float).reshape(-1, 10)
    x, y = b[:, 0] / 10, b[:, 1] / 10
    # Largest first: seen from far away a tile is drawn only up to the houses that still cover a pixel.
    order, table = tiled(b, x, y, -b[:, 4] * b[:, 5], tile)
    b, x, y = b[order], x[order], y[order]
    out = np.zeros(len(b), dtype=[("p", "<i2", 2), ("s", "u1", 4), ("k", "u1", 4)])
    out["p"] = np.stack([np.round(x / UNIT), np.round(-y / UNIT)], 1)
    turn = np.arctan2(-b[:, 3], b[:, 2]) % math.pi
    out["s"] = np.stack([b[:, 6].clip(20, 255), b[:, 4].clip(10, 255), b[:, 5].clip(10, 255), np.round(turn / math.pi * 256) % 256], 1)
    out["k"] = np.stack([b[:, 7] + 4 * b[:, 8], b[:, 9] % 251, 0 * x, 0 * x], 1)
    return out.view("u1").reshape(-1), table


def block_stream(polys):
    """[height dm, use, seed, corners, x, z, ...] per building, sorted by tile."""
    x, y = [p[3] / 10 for p in polys], [p[4] / 10 for p in polys]
    order, table = tiled(polys, x, y)
    stream, starts = [], []
    for i in order:
        p = polys[i]
        starts.append(len(stream))
        stream += [min(p[0], 32000), p[1], p[2] % 9973, (len(p) - 3) // 2]
        for k in range(3, len(p), 2):
            stream += [q(p[k] / 10), q(-p[k + 1] / 10)]
    # Tile table points into the stream instead of at building numbers.
    table = table.reshape(-1, 4)
    table[:, 2] = [starts[s] for s in table[:, 2]]
    return np.array(stream, "<i2"), table.reshape(-1)


def soften(pts, step):
    """Round the corners of a polyline and give it a point at least every `step` metres."""
    pts = [np.array(p, float) for p in pts]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        length = np.linalg.norm(p2 - p1)
        if length < 0.01:
            continue
        unit = lambda v: v / (np.linalg.norm(v) or 1)
        t1 = unit(p2 - p0) * min(length, np.linalg.norm(p1 - p0) or length)
        t2 = unit(p3 - p1) * min(length, np.linalg.norm(p3 - p2) or length)
        n = max(1, math.ceil(length / step))
        for k in range(n):
            t = k / n
            a, b = t * t, t * t * t
            out.append((2 * b - 3 * a + 1) * p1 + (b - 2 * a + t) * 0.8 * t1 + (3 * a - 2 * b) * p2 + (b - a) * 0.8 * t2)
    out.append(pts[-1])
    return np.array(out)


def thin(pts, eps):
    """Drop points that lie within `eps` metres of the line between their neighbours (Douglas-Peucker)."""
    pts = np.asarray(pts, float)
    keep, stack = np.zeros(len(pts), bool), [(0, len(pts) - 1)]
    keep[[0, -1]] = True
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d = pts[b] - pts[a]
        rel = pts[a + 1:b] - pts[a]
        t = np.clip((rel @ d) / max(d @ d, 1e-9), 0, 1)[:, None]
        off = np.linalg.norm(rel - t * d, axis=1)
        i = int(off.argmax())
        if off[i] > eps:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return pts[keep]


class Cover:
    """Is a point on some other road? Kerb lines stop where that is true."""

    def __init__(self, lines):
        self.cells = defaultdict(list)
        for k, l in enumerate(lines):
            for a, b in zip(l["pts"], l["pts"][1:]):
                n = max(1, math.ceil(math.dist(a[:2], b[:2]) / 18))
                seen = {(math.floor((a[0] + (b[0] - a[0]) * i / n) / 20) + dx, math.floor((a[1] + (b[1] - a[1]) * i / n) / 20) + dy)
                        for i in range(n + 1) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
                for c in seen:
                    self.cells[c].append((*a[:2], *b[:2], l["width"] / 2, k))

    def __call__(self, x, y, me, margin):
        for ax, ay, bx, by, half, k in self.cells.get((math.floor(x / 20), math.floor(y / 20)), ()):
            if k == me:
                continue
            dx, dy = bx - ax, by - ay
            t = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy or 1)))
            if math.hypot(x - ax - dx * t, y - ay - dy * t) < half - margin:
                return True
        return False


def major_stream(lines):
    """[class, lanes, oneway, width dm, points, then x, z, height dm, kerb flags] per road."""
    cover, stream = Cover(lines), []
    for k, l in enumerate(lines):
        pts = l["pts"]
        stream += [l["cls"], l["lanes"], l["oneway"], round(l["width"] * 10), len(pts)]
        for i, p in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            d = math.dist(a[:2], b[:2]) or 1
            nx, ny, half = -(b[1] - a[1]) / d, (b[0] - a[0]) / d, l["width"] / 2
            left = not cover(p[0] + nx * half, p[1] + ny * half, k, 0.4)
            right = not cover(p[0] - nx * half, p[1] - ny * half, k, 0.4)
            stream += [q(p[0]), q(-p[1]), round(p[2] * 10), int(left) + 2 * int(right)]
    return np.array(stream, "<i2")


def minor_stream(rows, eps=0.35):
    """[class, width dm, crossing, points, then x, z] per small street."""
    stream = []
    for cls, width, crossing, pts in rows:
        pts = thin(pts, eps)
        stream += [cls, round(width * 10), int(crossing), len(pts)]
        for p in pts:
            stream += [q(p[0]), q(-p[1])]
    return np.array(stream, "<i2")


# Painted ground: 1 parking, 2 tennis, 3 small court, 4 football or rugby, 5 hockey, 6 baseball, 7 paved square, 8 pool.
SPORT = {"tennis": 2, "badminton": 2, "basketball": 3, "futsal": 3, "volleyball": 3, "multi": 3, "soccer": 4, "rugby_union": 4, "archery": 4, "field_hockey": 5, "baseball": 6}


def area_stream(inside):
    """[kind, corners, x, z, ...] for car parks, sports fields and squares; bigger ones first."""
    found = {}
    for f in ("roads", "nature", "gates"):
        for e in json.loads((HOME / "osm" / f"{f}.json").read_text(encoding="utf8"))["elements"]:
            t, g = e.get("tags", {}), e.get("geometry")
            if not g or len(g) < 4 or g[0] != g[-1]:
                continue
            kind = 0
            if t.get("amenity") == "parking" and t.get("parking") not in ("underground", "multi-storey"):
                kind = 1
            elif t.get("leisure") == "pitch":
                kind = SPORT.get((t.get("sport") or "multi").split(";")[0], 3)
            elif t.get("highway") in ("pedestrian", "footway") and (t.get("area") == "yes" or t["highway"] == "pedestrian"):
                kind = 7
            elif t.get("leisure") == "swimming_pool":
                kind = 8
            pts = tidy([to_m(p) for p in g])
            if kind and len(pts) > 2 and all(inside(*p) for p in pts):
                found[e["id"]] = (kind, pts)
    size = lambda pts: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2)
    stream = []
    for kind, pts in sorted(found.values(), key=lambda r: -size(r[1])):
        stream += [kind, len(pts)]
        for p in pts:
            stream += [q(p[0]), q(-p[1])]
    print(f"{len(found)} lapangan, parkiran dan pelataran")
    return np.array(stream, "<i2")


def park_lamps(roads):
    """Lamps along the paths inside the GBK grounds. Their places are estimated; OpenStreetMap has none."""
    rows = []
    for r in roads:
        if r[0] not in (6, 8) or r[4] & 5:
            continue
        pts = np.array([(r[i] / 10, r[i + 1] / 10) for i in range(5, len(r), 3)])
        if not ((pts[:, 0] > -480) & (pts[:, 0] < 780) & (pts[:, 1] > -560) & (pts[:, 1] < 640)).all():
            continue
        step = np.hypot(*np.diff(pts, axis=0).T)
        run = np.concatenate([[0], np.cumsum(step)])
        for s in np.arange(9, run[-1], 27):
            x, y = np.interp(s, run, pts[:, 0]), np.interp(s, run, pts[:, 1])
            rows.append((x * 10, y * 10, 0, 60, 0, 4))
    return np.array(rows, float).reshape(-1, 6)


# ---- the official plan ------------------------------------------------------
J = "Jalan "
STREET = {
    "Panglima Polim": {J + "Panglima Polim Raya"}, "Kyai Maja": {J + "Kyai Maja"}, "Pati Unus": {J + "Pati Unus"}, "Pakubuwono VI": {J + "Pakubuwono VI"},
    "Hang Lekir 2": {J + "Hang Lekir", J + "Terusan Hang Lekir II"}, "Hang Lekir I": {J + "Terusan Hang Lekir I", J + "Hang Lekir"},
    "Asia Afrika": {J + "Asia Afrika"}, "Gerbang Pemuda": {J + "Gerbang Pemuda"}, "Gatot Subroto": {J + "Jenderal Gatot Subroto"},
    "Letjen S. Parman": {J + "Letnan Jenderal Siswondo Parman"}, "Trunojoyo": {J + "Trunojoyo"}, "Gunawarman": {J + "Gunawarman"}, "Senopati": {J + "Senopati"},
    "Suryo": {J + "Suryo Raya"}, "Kapten Tendean": {J + "Kapten Tendean"},
    "Terusan HR Rasuna Said": {J + "Terusan Kuningan Hajjah R. Rasuna Said", J + "Hajjah R. Rasuna Said"}, "HR Rasuna Said": {J + "Hajjah R. Rasuna Said"},
    "Prof. Dr. Satrio": {J + "Profesor Doktor Satrio"}, "KH Mas Mansyur": {J + "Kyai Haji Mas Mansyur"}, "Wolter Monginsidi": {J + "Robert Wolter Monginsidi"},
    "Raya Casablanca": {J + "Raya Casablanca"}, "Jenderal Sudirman": {J + "Jenderal Sudirman"}, "Majapahit": {J + "Majapahit"},
    "Medan Merdeka Barat": {J + "Medan Merdeka Barat"}, "MH Thamrin": {J + "Mohammad Husni Thamrin"}, "Tentara Pelajar": {J + "Tentara Pelajar"},
    "Teuku Nyak Arief": {J + "Teuku Nyak Arief"}, "Kebayoran Baru": {J + "Kebayoran Baru"}, "Bumi": {J + "Bumi"}, "MT Haryono": {J + "Letnan Jenderal MT Haryono"},
}
# Where each route starts or ends: a point and the street it lies on.
ENDS = {
    "Blok M": (metres(-6.2455, 106.7980), "Panglima Polim"), "Slipi": (metres(-6.1880, 106.7975), "Letjen S. Parman"),
    "Tanah Abang": (metres(-6.1886, 106.8150), "KH Mas Mansyur"), "Harmoni": (metres(-6.1680, 106.8212), "Majapahit"),
    "Kampung Melayu": ((4661, -644), "Raya Casablanca"), "Pancoran / Cawang": (metres(-6.2432, 106.8650), "MT Haryono"),
}


def read_routes():
    """The street lists are kept once, in event.ts."""
    text = (HERE.parent / "src" / "event.ts").read_text(encoding="utf8")
    block = text[text.index("export const ROUTES"):text.index("export interface Place")]
    for m in re.finditer(r"\{ id: '(\w+)', from: '([^']+)', to: '([^']+)', streets: \[(.*?)\]", block):
        names = [n.replace(" (putar balik)", "") for n in re.findall(r"'([^']+)'", m[4])]
        yield m[1], m[2], m[3], names


# The two Hang Lekir streets share a name on the map; the list means one after the other.
PART = {"Hang Lekir 2": {J + "Hang Lekir", J + "Terusan Hang Lekir II"}, "Hang Lekir I": {J + "Terusan Hang Lekir I"}}
# Where the angle alone misleads: the road bends without a junction, a street forks off, or an interchange loops around.
SPECIAL = {("Majapahit", "Medan Merdeka Barat"): "terus", ("Gatot Subroto", "Kapten Tendean"): "kiri", ("Letjen S. Parman", "Tentara Pelajar"): "lalu", ("Tentara Pelajar", "Teuku Nyak Arief"): "lalu"}
# Streets under the odd-even rule on weekdays (Pergub DKI 88/2019) that these routes touch.
# Google Maps also weighs traffic. Where it chose other roads (checked for all seven routes on 26 December 2026)
# these points hold the route; its distances then agree with ours to within 0.2 km.
HOLD = {"a3": [(-6.23661, 106.81412), (-6.22506, 106.82939)], "b2": [(-6.22700, 106.81784), (-6.23928, 106.81823)], "d1": [(-6.23928, 106.81823), (-6.23235, 106.79413)]}
ODD_EVEN = {
    J + "Panglima Polim Raya": "Panglima Polim", J + "Jenderal Gatot Subroto": "Gatot Subroto", J + "Letnan Jenderal Siswondo Parman": "S. Parman", J + "Jenderal Sudirman": "Jenderal Sudirman",
    J + "Mohammad Husni Thamrin": "MH Thamrin", J + "Medan Merdeka Barat": "Medan Merdeka Barat", J + "Majapahit": "Majapahit", J + "Letnan Jenderal MT Haryono": "MT Haryono", J + "Hajjah R. Rasuna Said": "HR Rasuna Said",
}


def directions(net, path, streets):
    """Per listed street: metres until the next one (0 for the last) and the turn onto it."""
    pts = [net.xy[n] for n in path]
    names = [next((n for to, _, n, _ in net.out[a] if to == b), "") for a, b in zip(path, path[1:])]
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + math.dist(a, b))
    bearing = lambda i: math.degrees(math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]))

    def turned(leave, enter):
        """Degrees turned to the left between 45 m before leaving one street and 45 m along the next."""
        legs = [i for i in range(len(names)) if run[i + 1] > run[leave] - 45 and run[i] < run[enter] + 45 and run[i + 1] - run[i] > 0.5]
        return sum((bearing(b) - bearing(a) + 180) % 360 - 180 for a, b in zip(legs, legs[1:]))

    own = lambda s: PART.get(s, STREET[s])
    starts, ends, at = [], [], 0
    for k, s in enumerate(streets):
        i = next(i for i in range(at, len(names)) if names[i] in own(s))
        after = own(streets[k + 1]) if k + 1 < len(streets) else set()
        at = next((j for j in range(i + 1, len(names)) if names[j] in after), len(names))
        starts.append(i)
        ends.append(max(q for q in range(i, at) if names[q] in own(s)) + 1)
    out = []
    for k, s in enumerate(streets):
        turn = "mulai"
        if k:
            angle = turned(ends[k - 1], starts[k])
            turn = SPECIAL.get((streets[k - 1], s)) or ("terus" if abs(angle) < 45 else "kiri" if angle > 0 else "kanan")
        metres_ = run[starts[k + 1]] - run[starts[k]] if k + 1 < len(streets) else 0
        out.append({"street": s, "metres": int(round(metres_, -1)), "turn": turn})
    odd = [label for name, label in ODD_EVEN.items() if sum(run[i + 1] - run[i] for i in range(len(names)) if names[i] == name) > 150]
    order = {ODD_EVEN[n]: i for i, n in reversed(list(enumerate(names))) if n in ODD_EVEN}
    return out, sorted(odd, key=order.get)


def on_foot():
    """Walks inside GBK: from each gate to its plaza, over mapped paths and along the dashed routes of the promoter's
    map (iMe Indonesia, 23 December 2026, slide 2). Stops keep to those routes: x east, y north, in metres."""
    west, north, east = (-408, 2), (12, 330), [(385, 332), (478, 250), (478, 2)]
    paths = json.loads((HOME / "osm" / "roads.json").read_text(encoding="utf8"))["elements"]
    foot, link = {}, defaultdict(list)
    for e in paths:
        if e.get("tags", {}).get("highway") not in ("footway", "path", "pedestrian", "service", "living_street", "residential", "track", "steps", "tertiary", "unclassified") or not e.get("geometry"):
            continue
        pts = [to_m(p) for p in e["geometry"]]
        if not any(math.hypot(*p) < 900 for p in pts):
            continue
        for a, b, p, r in zip(e["nodes"], e["nodes"][1:], pts, pts[1:]):
            foot[a], foot[b] = p, r
            link[a].append((b, math.dist(p, r)))
            link[b].append((a, math.dist(p, r)))
    ring = lambda theta, k: (0.9 + math.cos(math.radians(180 - theta)) * 133.8 * k, 2.4 - math.sin(math.radians(180 - theta)) * 160 * k)
    walks = {}
    for plaza, theta, gates in (("barat", 0, {1: [], 2: [west], 11: [(-425, 200), west]}), ("tenggara", 128, {5: [], 6: []}), ("timur", 180, {7: [], 9: east}), ("utara", 270, {10: [], 9: [east[0], north], 11: [north]})):
        goal = ring(theta, 1.1)
        for gate, stops in gates.items():
            start, total = metres(*PLACES[f"gate-{gate}"]), 0.0
            first, walked = min(foot, key=lambda n: math.dist(foot[n], start)), []
            for stop in [*stops, goal]:
                best, came, queue = {first: 0.0}, {}, [(0.0, first)]
                while queue:
                    c, n = heapq.heappop(queue)
                    if c > best[n]:
                        continue
                    for to, d in link[n]:
                        if c + d < best.get(to, math.inf):
                            best[to], came[to] = c + d, n
                            heapq.heappush(queue, (c + d, to))
                end = min(best, key=lambda n: math.dist(foot[n], stop))
                path, n = [end], end
                while n in came:
                    n = came[n]
                    path.append(n)
                walked += path[::-1] if not walked else path[-2::-1]
                total, first = total + best[end], end
            pts = thin([start, *[foot[n] for n in walked], goal], 1.5)
            # Points beside each corner keep the long stretches straight when the corners are rounded.
            near = [q for p, r in zip(pts, pts[1:]) for t in [12 / max(math.dist(p, r), 1)] for q in ([p, p + (r - p) * t, r - (r - p) * t] if t < 0.4 else [p])]
            line = soften([(*p, 0) for p in [*near, pts[-1]]], 12)
            walks[f"{plaza}-{gate}"] = [v for x, y, h in line for v in (round(float(x), 1), round(float(-y), 1), 0)]
            print(f"jalan kaki {plaza} dari pintu {gate}: {total:.0f} m, sisa ke plaza {math.dist(foot[end], goal):.0f} m")
    return walks


def plan(wide, city):
    net = Network(wide, to_m)
    # Height of the road under every point, so lines climb flyovers with the road.
    decks = [(r[i] / 10, r[i + 1] / 10, r[i + 2] / 10) for r in city["links"] for i in range(8, len(r), 3)]
    deck_pts = np.array([p for p in decks])
    tree = cKDTree(deck_pts[:, :2])

    def lay(path):
        flat = np.array([net.xy[n] for n in path])
        d, i = tree.query(flat, distance_upper_bound=2.5)
        z = np.where(np.isfinite(d), deck_pts[np.minimum(i, len(deck_pts) - 1), 2], 0)
        line = soften(np.column_stack([flat, z]), 14)
        smooth = np.convolve(np.pad(line[:, 2], 2, "edge"), np.ones(5) / 5, "valid")
        return [[round(float(x), 1), round(float(-y), 1), round(float(h), 1)] for (x, y, _), h in zip(line, smooth)]

    def flat(rows):
        return [v for r in rows for v in r]

    routes, guide = {}, {}
    for rid, start, end, streets in read_routes():
        (a, sa), (b, sb) = ENDS[start], ENDS[end]
        names = [STREET[s] for s in streets]
        if names[0] != STREET[sa]:
            names.insert(0, STREET[sa])
        if names[-1] != STREET[sb]:
            names.append(STREET[sb])
        path, _ = net.follow(net.near(*a, STREET[sa], 170), net.near(*b, STREET[sb], 170), names)
        used = [n for n, d in net.street_of(path) if d > 60 and n]
        missing = [s for s in streets if not STREET[s] & set(n for n, _ in net.street_of(path))]
        length = sum(math.dist(net.xy[p], net.xy[r]) for p, r in zip(path, path[1:]))
        # One label per listed street, at the middle of its longest stretch on this route.
        steps = [(next((n for to, _, n, _ in net.out[p] if to == r), ""), p, r) for p, r in zip(path, path[1:])]
        labels, at = [], 0
        for k, s in enumerate(streets):
            # The listed order decides which visit counts: Gatot Subroto can come up twice on one route.
            later = STREET[streets[k + 1]] if k + 1 < len(streets) else set()
            i = next((i for i in range(at, len(steps)) if steps[i][0] in STREET[s]), None)
            if i is None:
                continue
            j = i
            while j < len(steps) and not (steps[j][0] in later and steps[j][0] not in STREET[s]):
                j += 1
            own = [q_ for q_ in range(i, j) if steps[q_][0] in STREET[s]]
            x, y = net.xy[steps[own[len(own) // 2]][1]]
            labels.append([s, round(x, 1), round(-y, 1)])
            at = i + 1 if later & STREET[s] else j
        routes[rid] = {"km": round(length / 1000, 1), "line": flat(lay(path)), "labels": labels}
        steps_, odd = directions(net, path, streets)
        via, share = net.guide(path)
        if rid in HOLD:
            via = [min(path, key=lambda n: math.dist(net.xy[n], ((lon - LON0) * KX, (lat - LAT0) * KY))) for lat, lon in HOLD[rid]]
        place = lambda n: [round(LAT0 + net.xy[n][1] / KY, 5), round(LON0 + net.xy[n][0] / KX, 5)]
        guide[rid] = {"km": round(length / 1000, 1), "steps": steps_, "odd": odd, "via": [place(n) for n in (path[0], *via)], "to": place(path[-1])}
        print(f"   titik panduan menahan {share:.0%} jalur | ganjil genap: {', '.join(odd) or '-'}")
        print(f"{rid} {length / 1000:.1f} km {'LENGKAP' if not missing else 'TIDAK LEWAT ' + ', '.join(missing)} | {len(used)} jalan")

    loop = ["Gerbang Pemuda", "Asia Afrika", "Hang Lekir I", "Jenderal Sudirman", "Gatot Subroto", "Gerbang Pemuda"]
    gate10 = net.near(13, 562, STREET["Gerbang Pemuda"], 60)
    best = min((net.follow([n], [n], [STREET[s] for s in loop]) for n in gate10 if any(to in STREET["Gerbang Pemuda"] for _, _, to, _ in net.out[n])), key=lambda r: r[1])[0]
    print("shuttle", " > ".join(f"{n.replace(J, '')} {d:.0f}" for n, d in net.street_of(best) if d > 40))
    shuttle = {"km": round(sum(math.dist(net.xy[p], net.xy[r]) for p, r in zip(best, best[1:])) / 1000, 1), "line": flat(lay(best))}

    walks = on_foot()

    statue, semanggi, corner = metres(-6.22932, 106.79942), (1185, -235), (640, 610)
    keep = {
        "gerbang-pemuda": (STREET["Gerbang Pemuda"], lambda x, y: True),
        "asia-afrika": (STREET["Asia Afrika"], lambda x, y: y > statue[1] - 60),
        "pintu-satu": ({J + "Pintu Satu Senayan"}, lambda x, y: True),
        # Along Sudirman, measured on the axis from the statue to Semanggi.
        "sudirman": (STREET["Jenderal Sudirman"], lambda x, y: statue[1] - 20 < y and x < semanggi[0]),
        "gatot-subroto": (STREET["Gatot Subroto"], lambda x, y: corner[0] - 60 < x < semanggi[0] + 10 and y > semanggi[1] - 10),
    }
    segments = {}
    for sid, (names, ok) in keep.items():
        rows = []
        for e in wide:
            t, g = e.get("tags", {}), e.get("geometry")
            if t.get("name") not in names or t.get("highway") in ("residential", "living_street", "service") or not g:
                continue
            run = []
            for n, p in [*zip(e["nodes"], map(to_m, g)), (None, None)]:
                if p and ok(*p):
                    run.append(n)
                elif run:
                    if len(run) > 1:
                        code, per_lane, lanes = ROAD[t["highway"]]
                        rows.append({"w": round(int(number(t.get("lanes")) or lanes) * per_lane, 1), "line": flat(lay(run))})
                    run = []
        total = sum(math.dist(r["line"][i:i + 2], r["line"][i + 3:i + 5]) for r in rows for i in range(0, len(r["line"]) - 3, 3))
        print(f"ruas {sid}: {len(rows)} potong, {total / 1000:.2f} km lajur jalan")
        segments[sid] = rows
    return routes, shuttle, segments, walks, guide


# name: (lat, lon). Checked against OpenStreetMap objects named in the comment.
PLACES = {
    "stadion": (-6.21858, 106.80261),
    "fx": (-6.22460, 106.80374), "plaza-senayan": (-6.22557, 106.79960), "stc": (-6.22783, 106.79877), "senayan-city": (-6.22732, 106.79711),
    "senayan-park": (-6.21252, 106.80422), "sarinah": (-6.18769, 106.82376), "wisma-nusantara": (-6.19392, 106.82379), "uob": (-6.19898, 106.82235),
    "city-tower": (-6.19915, 106.82364), "thamrin-nine": (-6.19904, 106.82125), "wisma-bni": (-6.20357, 106.82031), "mrt-dukuh-atas": (-6.20080, 106.82279),
    "stasiun-sudirman": (-6.20241, 106.82345), "bni-city": (-6.20159, 106.81972), "grand-indonesia": (-6.19576, 106.82088), "menara-bca": (-6.19673, 106.82241),
    "lot-17": (-6.22909, 106.80858), "pacific-place": (-6.22478, 106.80985), "asia-tower": (-6.21747, 106.81666),
    "layby-1": (-6.21850, 106.79860), "koni": (-6.22192, 106.80046), "pintu-4": (-6.22223, 106.80262), "wisma-fajar": (-6.22218, 106.80145), "wisma-serbaguna": (-6.22378, 106.80173),
    "gate-1": (-6.21858, 106.79874), "gate-2": (-6.22088, 106.79900), "gate-3": (-6.22145, 106.80039), "gate-5": (-6.22342, 106.80384), "gate-6": (-6.22334, 106.80615),
    "gate-7": (-6.22187, 106.80878), "gate-9": (-6.21278, 106.80622), "gate-10": (-6.21371, 106.80267), "gate-11": (-6.21555, 106.79835), "gate-12": (-6.21729, 106.79847),
    "istora": (-6.22239, 106.80862), "senayan": (-6.22673, 106.80249), "palmerah": (-6.20792, 106.79723), "manggarai": (-6.20865, 106.84567),
    "halte-senayan": (-6.22430, 106.80568), "halte-gbk-2": (-6.22410, 106.80560), "bundaran-hi": (-6.19499, 106.82307), "semanggi": (-6.21990, 106.81420),
    "patung-pemuda": (-6.22932, 106.79942), "blok-m": (-6.24446, 106.79813),
}


def pack_city(city, wide, inside, bounds):
    x0, y0, x1, y1 = bounds
    houses, house_tiles = house_rows(city["boxes"])
    blocks, block_tiles = block_stream(city["polys"])
    major = [{"cls": r[2], "lanes": r[3], "oneway": r[4], "width": r[5] / 10,
              "pts": soften([(r[i] / 10, r[i + 1] / 10, r[i + 2] / 10) for i in range(8, len(r), 3)], 11)} for r in city["links"] if not r[7]]
    points = lambda r: [(r[i] / 10, r[i + 1] / 10) for i in range(5, len(r), 3)]
    minor = [(r[0], r[3] / 10, bool(r[4] & 2), points(r)) for r in city["roads"] if r[0] in (4, 5, 6, 8, 12) and not r[4] & 5 and len(r) > 8]
    rails = []
    for r in city["roads"]:
        if r[0] in (10, 11) and not r[4] & 1:
            pts = soften([(r[i] / 10, r[i + 1] / 10, r[i + 2] / 10) for i in range(5, len(r), 3)], 16)
            rails += [r[0], round(r[3]), len(pts)]
            for p in pts:
                rails += [q(p[0]), q(-p[1]), round(p[2] * 10)]
    t = np.asarray(city["trees"], float).reshape(-1, 4)
    order, tree_tiles = tiled(t, t[:, 0] / 10, t[:, 1] / 10)
    t = t[order]
    l = np.asarray(city["lamps"], float).reshape(-1, 6)
    l = np.concatenate([l[l[:, 2] < 300], park_lamps(city["roads"])])
    write_bin(OUT / "kota.bin", {
        "houses": houses, "houseTiles": house_tiles, "blocks": blocks, "blockTiles": block_tiles,
        "major": major_stream(major), "minor": minor_stream(minor), "rails": np.array(rails, "<i2"), "areas": area_stream(inside),
        "treePos": np.stack([np.round(t[:, 0] / 10 / UNIT), np.round(-t[:, 1] / 10 / UNIT)], 1).astype("<i2").reshape(-1),
        "treeInfo": np.stack([t[:, 3].clip(0, 255), t[:, 2]], 1).astype("u1").reshape(-1), "treeTiles": tree_tiles,
        "lampPos": np.stack([np.round(l[:, 0] / 10 / UNIT), np.round(-l[:, 1] / 10 / UNIT)], 1).astype("<i2").reshape(-1),
        "lampInfo": np.stack([l[:, 2].clip(0, 255), l[:, 3] + 128, 128 - l[:, 4], l[:, 5]], 1).astype("u1").reshape(-1),
    }, {"unit": UNIT, "tile": TILE, "bounds": [x0, -y1, x1, -y0], "modelled": {k: [[round(x, 1), round(-y, 1)] for x, y in v] for k, v in city["modelled"].items()}, "count": city["count"]})

    # ---- beyond the detailed square ---------------------------------------
    outer, small = [], []
    for e in wide:
        h, g = e["tags"].get("highway"), e.get("geometry")
        if h not in ROAD or not g:
            continue
        pts = [to_m(p) for p in g]
        if all(inside(*p) for p in pts):
            continue
        code, per_lane, lanes = ROAD[h]
        lanes = int(number(e["tags"].get("lanes")) or lanes)
        one = e["tags"].get("oneway") in ("yes", "1", "true") or h == "motorway"
        if code <= 3:
            outer.append({"cls": code, "lanes": lanes, "oneway": int(one), "width": lanes * per_lane, "pts": soften([(*p, 0) for p in pts], 40)})
        else:
            small.append((code, 5.2 if code == 4 else 3, False, pts))
    rows = []
    lines = np.array([(*a, math.atan2(b[1] - a[1], b[0] - a[0])) for _, _, _, pts in small for a, b in zip(pts, pts[1:]) if math.dist(a, b) > 4])
    near = cKDTree(lines[:, :2])
    for f in sorted((HOME / "osm" / "luar").glob("*.json")):
        for s, w, n, e in json.loads(f.read_text()):
            (ax, ay), (bx, by) = metres(s, w), metres(n, e)
            cx, cy, dx, dy = (ax + bx) / 2, (ay + by) / 2, bx - ax, by - ay
            if inside(cx, cy) or dx * dy < 45:
                continue
            rows.append((cx, cy, dx, dy))
    if rows:
        r = np.array(sorted(set(rows)))
        # OpenStreetMap gives the place and size here; the turn follows the nearest street and the height is a guess.
        turn = lines[near.query(r[:, :2])[1], 2]
        c, s = np.abs(np.cos(turn)), np.abs(np.sin(turn))
        # Bounding box of a turned rectangle, solved back for its sides.
        det = np.where(np.abs(c * c - s * s) < 0.35, np.inf, c * c - s * s)
        a = np.where(np.isfinite(det), (r[:, 2] * c - r[:, 3] * s) / det, (r[:, 2] + r[:, 3]) / 2 / (c + s))
        b = np.where(np.isfinite(det), (r[:, 3] * c - r[:, 2] * s) / det, (r[:, 2] + r[:, 3]) / 2 / (c + s))
        lo = 0.45 * np.minimum(r[:, 2], r[:, 3])
        a, b = np.maximum(a, lo), np.maximum(b, lo)
        swap = b > a
        a, b, turn = np.where(swap, b, a), np.where(swap, a, b), np.where(swap, turn + math.pi / 2, turn)
        rnd = np.random.default_rng(3).random((len(r), 3))
        size = a * b
        big = size > 520
        h = np.where(big, 7 + 9 * rnd[:, 0], np.where(size > 160, 5 + 6 * rnd[:, 0], 3.6 + 3.6 * rnd[:, 0]))
        boxes = np.stack([r[:, 0] * 10, r[:, 1] * 10, np.cos(turn) * 1000, np.sin(turn) * 1000, a * 5, b * 5, h * 10, np.where(big, 3, np.where(rnd[:, 1] < 0.7, 1, 2)), np.where(big, 2, np.where(rnd[:, 2] < 0.2, 1, 0)), rnd[:, 2] * 250], 1)
        far, far_tiles = house_rows(boxes, FAR_TILE)
        write_bin(OUT / "luar.bin", {"houses": far, "houseTiles": far_tiles, "major": major_stream(outer), "minor": minor_stream(small, 1.2)}, {"unit": UNIT, "tile": FAR_TILE, "count": len(r)})

    from PIL import Image
    Image.open(HOME / "ground.png").convert("RGB").resize((1024, round(1024 * (y1 - y0) / (x1 - x0))), Image.LANCZOS).save(OUT / "tanah.webp", quality=82, method=6)
    print(f"tanah.webp: {(OUT / 'tanah.webp').stat().st_size / 1e3:.0f} KB")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:] == ["kaki"]:
        out = OUT / "rencana.json"
        out.write_text(json.dumps({**json.loads(out.read_text(encoding="utf8")), "walks": on_foot()}, separators=(",", ":")), encoding="utf8")
        return
    city = json.loads((HOME / "city.json").read_text(encoding="utf8"))
    wide = json.loads((HOME / "osm" / "wide.json").read_text(encoding="utf8"))["elements"]
    x0, y0, x1, y1 = city["bounds"]
    inside = lambda x, y: x0 <= x <= x1 and y0 <= y <= y1
    if sys.argv[1:] != ["jalur"]:
        pack_city(city, wide, inside, (x0, y0, x1, y1))

    routes, shuttle, segments, walks, guide = plan(wide, city)
    places = {k: [round(metres(*v)[0], 1), round(-metres(*v)[1], 1), *v] for k, v in PLACES.items()}
    out = OUT / "rencana.json"
    out.write_text(json.dumps({"routes": routes, "shuttle": shuttle, "segments": segments, "walks": walks, "places": places}, separators=(",", ":")), encoding="utf8")
    print(f"rencana.json: {out.stat().st_size / 1e3:.0f} KB")
    # The panel shows these without waiting for the 3D map, so they are built into the page.
    rows = ",\n".join(f'  "{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in guide.items())
    (HERE.parent / "src" / "jalur.json").write_text(f"{{\n{rows}\n}}\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
