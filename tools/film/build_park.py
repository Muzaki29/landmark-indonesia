"""Turn the raw map of a park into the file its realistic film loads.

    python -X utf8 tools/film/build_park.py tmii

Reads  film/<id>/film.json and artifacts/film/<id>/osm/*.json
Writes artifacts/film/<id>/park.json, land.bin (ground height) and land.png (ground cover)

Metres from the film origin, x east and y north. The map supplies outlines and
lines. Trees are an estimate: they are scattered where the map leaves room and
kept out of the places the photos show as open.
"""

from __future__ import annotations

import json
import math
import random
import sys
from collections import Counter
from pathlib import Path

from build_city import ROOT, area, guess_height, number, oriented_box, tidy

WIDTH = {"motorway": 11, "trunk": 10, "primary": 9, "secondary": 8, "tertiary": 7, "residential": 5, "unclassified": 5.5, "living_street": 4, "service": 5}
LANE = 3.2


def inside(ring, x, y):
    odd, j = False, len(ring) - 1
    for i in range(len(ring)):
        (ax, ay), (bx, by) = ring[i], ring[j]
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            odd = not odd
        j = i
    return odd


def spaced(ring, gap):
    """The same closed outline with points about `gap` metres apart."""
    out = []
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        n = max(1, round(math.dist((ax, ay), (bx, by)) / gap))
        out.extend((ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n))
    return out


def turf(ring, seed):
    """Triangles for the grass on one island: flat along the wall, gently mounded inside."""
    import numpy as np
    from scipy.spatial import Delaunay, cKDTree

    size = abs(area(ring))
    gap = min(1.7, max(0.35, math.sqrt(size) / 16))
    edge = np.array(spaced(ring, gap * 0.8))
    x0, y0 = edge.min(0)
    x1, y1 = edge.max(0)
    rng = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(x0, x1, gap), np.arange(y0, y1, gap * 0.87))
    gx[1::2] += gap / 2
    inner = np.stack([gx.ravel(), gy.ravel()], 1) + rng.uniform(-0.2, 0.2, (gx.size, 2)) * gap
    near = cKDTree(np.array(spaced(ring, 0.25)))
    inner = inner[[inside(ring, *p) for p in inner]]
    if len(inner):
        inner = inner[near.query(inner)[0] > gap * 0.55]
    pts = np.concatenate([edge, inner]) if len(inner) else edge
    tri = Delaunay(pts).simplices
    mid = pts[tri].mean(1)
    tri = tri[[inside(ring, *p) for p in mid]]
    d = near.query(pts)[0]
    d[:len(edge)] = 0
    wave = sum(np.sin(pts[:, 0] * a + pts[:, 1] * b + c) for a, b, c in ((0.21, 0.13, 1.0), (-0.11, 0.24, 4.0), (0.37, -0.31, 2.0))) / 3
    rise = min(1.5, 0.12 * math.sqrt(size))
    h = rise * (1 - np.exp(-np.maximum(d - 0.4, 0) / (1.4 + rise * 2.4))) * (0.72 + 0.42 * wave)
    a, b, c = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    flip = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) < 0
    tri[flip] = tri[flip][:, [0, 2, 1]]
    return [round(float(v), 2) for p, k in zip(pts, h) for v in (p[0], p[1], k)], [int(v) for v in tri.ravel()]


def let_sun_in(trees, sunlit, ground):
    """Keep trees below the sunbeams that a photograph shows on open ground."""
    import numpy as np
    out = []
    for i in range(0, len(trees), 4):
        x, y, kind, tall = trees[i:i + 4]
        for s in sunlit:
            (x0, y0, x1, y1), (az, el) = s["box"], map(math.radians, s["sun"])
            px, py = np.meshgrid(np.arange(x0, x1 + 1, 4), np.arange(y0, y1 + 1, 4))
            along = (x - px) * math.sin(az) + (y - py) * math.cos(az)
            across = np.abs((x - px) * math.cos(az) - (y - py) * math.sin(az))
            hit = (along > 2) & (across < 2 + tall * 0.35)
            if hit.any():
                tall = min(tall, along[hit].min() * math.tan(el) + 0.5 - ground(x, y))
        if tall >= 2:
            out.extend((x, y, 6 if tall < 6 else kind, round(float(tall), 1)))
    print(f"sinar matahari: {(len(trees) - len(out)) // 4} pohon dibuang")
    return out


def match_photo(trees, sight, ground):
    """Fit tree heights to a photograph taken from a known spot.

    The treetop line of the picture limits every tree in view. Where no tree
    reaches that line, the one that needs the least extra height grows to it.
    """
    (cx, cy, cz), (w, h) = sight["camera"], sight["size"]
    yaw, pitch = math.radians(sight["yaw"]), math.radians(sight["pitch"])
    f = h / 2 / math.tan(math.radians(sight["fov"]) / 2)
    ahead = (math.cos(yaw) * math.cos(pitch), math.sin(yaw) * math.cos(pitch), math.sin(pitch))
    right = (math.sin(yaw), -math.cos(yaw), 0)
    up = (-math.cos(yaw) * math.sin(pitch), -math.sin(yaw) * math.sin(pitch), math.cos(pitch))
    dot = lambda a, b: sum(p * q for p, q in zip(a, b))
    tops = sight["tops"]

    def line(x):
        for (a, b), (c, d) in zip(tops, tops[1:]):
            if x <= c:
                return b + (d - b) * max(0, x - a) / (c - a)
        return tops[-1][1]

    SHAPE = {0: (21, 11), 1: (16, 6.4), 2: (20, 6), 3: (13, 4.4), 4: (11.5, 3.4), 5: (12, 1.35), 6: (4.6, 1.7)}
    MOST = {0: 31, 1: 27, 2: 31, 3: 21, 4: 17, 5: 18, 6: 7}
    reach = lambda kind, tall: SHAPE[kind][1] * (tall / SHAPE[kind][0]) ** 0.7
    seen, out = [], []
    for i in range(0, len(trees), 4):
        x, y, kind, tall = trees[i:i + 4]
        g = ground(x, y)
        d = (x - cx, y - cy, 0)
        deep = dot(d, ahead)
        if deep < 4:
            out.extend((x, y, kind, tall))
            continue
        column = w / 2 + f * dot(d, right) / deep
        half = f * reach(kind, tall) / deep
        if not -half < column < w + half:
            out.extend((x, y, kind, tall))
            continue
        # Height above the lake at which the ray through a picture row passes this tree.
        level = lambda row, far=math.hypot(*d[:2]): cz + far * math.tan(pitch + math.atan((h / 2 - row) / f))
        row = max(line(column + half * q) for q in (-0.5, -0.25, 0, 0.25, 0.5))
        # Only some trees reach the line; the others stay a few pixels below it, or the wood would look clipped.
        row += (math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1) ** 0.7 * 15
        if deep < 100:
            row = h + 6
        for c in sight["clear"]:
            if c["x"][0] - half * 0.6 < column < c["x"][1] + half * 0.6 and deep < c["to"]:
                row = max(row, c["y"])
        room = level(row) - g
        if tall > room:
            if room < 1.8:
                continue
            tall, kind = (room, 6) if room < 6.5 else (room, 1 if kind == 0 and room < 11 else kind)
        seen.append([x, y, kind, tall, g, column, half, deep, room, level])
    grown = 0
    for col in range(8, w, 16):
        need = line(col)
        best, tallest = None, h
        for t in seen:
            x, y, kind, tall, g, column, half, deep, room, level = t
            q = abs(col - column) / half
            if q > 0.55 or kind in (3, 5, 6):
                continue
            tallest = min(tallest, h / 2 - f * math.tan(math.atan((g + tall - cz) / math.dist((x, y), (cx, cy))) - pitch))
            want = min(room, MOST[kind])
            if g + want >= level(need) - 0.8 and (best is None or want - tall < best[0]):
                best = (want - tall, t, want)
        if tallest > need + 5 and best and best[0] > 0:
            best[1][3] = best[2]
            grown += 1
    for x, y, kind, tall, *_ in seen:
        out.extend((x, y, kind, round(tall, 1)))
    print(f"foto menara: {len(seen)} pohon terlihat, {grown} ditinggikan, {(len(trees) - len(out)) // 4} dibuang")
    return out


def load(home, pattern):
    found = {}
    for f in sorted((home / "osm").glob(pattern)):
        for e in json.loads(f.read_text(encoding="utf8"))["elements"]:
            found[(e["type"], e["id"])] = e
    return found


def build(film_id):
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage

    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    home, park = ROOT / "artifacts" / "film" / film_id, film["park"]
    lat0, lon0 = film["origin"]
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110574
    to = lambda p: ((p["lon"] - lon0) * kx, (p["lat"] - lat0) * ky)
    flat = lambda pts: [round(v, 2) for p in pts for v in p]
    rings_of = lambda e, role=None: [e["geometry"]] if e.get("geometry") else [m["geometry"] for m in e.get("members", []) if m.get("geometry") and (role is None or m.get("role") == role)]

    nature, extra, roads = load(home, "nature.json"), load(home, "extra.json"), load(home, "roads.json")

    # ---- the lake and the islands that make its map ------------------------
    lake = [to(p) for p in max(rings_of(nature[("relation", park["lake"])], "outer"), key=lambda g: abs(area([to(p) for p in g])))]
    lake = lake[:-1] if lake[0] == lake[-1] else lake
    if area(lake) < 0:
        lake.reverse()
    islands, seen = [], set()
    named = {("way", e["id"]): e for (kind, _), e in extra.items() if kind == "way" and e.get("tags", {}).get("place") in ("island", "islet")}
    for e in list(named.values()) + [{"tags": {}, "geometry": g} for g in rings_of(nature[("relation", park["lake"])])]:
        ring = [to(p) for p in e["geometry"]]
        ring = ring[:-1] if ring[0] == ring[-1] else ring
        cx, cy = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
        key = (round(cx), round(cy))
        if abs(area(ring)) > 0.6 * abs(area(lake)) or key in seen or not inside(lake, cx, cy) and not any(inside(lake, *p) for p in ring):
            continue
        seen.add(key)
        ring = ring if area(ring) > 0 else ring[::-1]
        verts, faces = turf(ring, len(islands))
        islands.append({"name": e.get("tags", {}).get("name", ""), "area": round(area(ring)), "ring": flat(ring), "verts": verts, "faces": faces})
    ponds = []
    for (kind, eid), e in nature.items():
        t = e.get("tags", {})
        if t.get("natural") == "water" and eid != park["lake"]:
            for g in rings_of(e, None if kind == "way" else "outer"):
                ring = tidy([to(p) for p in g])
                if len(ring) > 2 and math.hypot(*ring[0]) < 1500:
                    ponds.append(flat(ring if area(ring) > 0 else ring[::-1]))

    # ---- roads, paths and the two lines overhead ----------------------------
    ways, paths, cable, rail = [], [], [], []
    for (_, wid), e in sorted(roads.items()):
        t, pts = e.get("tags", {}), [to(p) for p in e.get("geometry") or []]
        if len(pts) < 2 or min(math.hypot(*p) for p in pts) > 2200:
            continue
        kind = t.get("highway", "")
        if t.get("aerialway"):
            cable.append(flat(pts))
        elif t.get("railway") == "tram":
            rail.append(flat(pts))
        elif kind in ("footway", "path", "steps", "pedestrian", "cycleway"):
            paths.append({"id": wid, "steps": kind == "steps", "bridge": bool(t.get("bridge")), "pts": flat(pts)})
        elif kind.replace("_link", "") in WIDTH and not t.get("tunnel"):
            base = kind.replace("_link", "")
            lanes = number(t.get("lanes"))
            ways.append({"kind": base, "width": max(lanes * LANE, 3.5) if lanes else WIDTH[base], "bridge": bool(t.get("bridge")), "pts": flat(pts)})

    # ---- buildings: outlines in the park, plain boxes for the city around it -
    border = [to(p) for p in rings_of(extra[("way", park["border"])])[0]]
    houses, city, stats = [], [], Counter()
    for tile in ("sw", "se", "nw", "ne"):
        for (kind, bid), e in load(home, f"buildings_{tile}.json").items():
            t = e.get("tags", {})
            if t.get("building") in (None, "no") or t.get("layer", "0").startswith("-"):
                continue
            for g in rings_of(e, None if kind == "way" else "outer"):
                ring = tidy([to(p) for p in g])
                if len(ring) < 3:
                    continue
                size = abs(area(ring))
                cx, cy = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
                far = math.hypot(cx, cy)
                if size < 12 or far > 2300:
                    continue
                height, known = guess_height(t, size, bid)
                if inside(border, cx, cy):
                    houses.append({"id": bid, "name": t.get("name", ""), "kind": t["building"], "height": round(height, 1), "known": known, "ring": flat(ring if area(ring) > 0 else ring[::-1])})
                    stats["bangunan di taman"] += 1
                elif size > (30 if far < 1300 else 90):
                    box = oriented_box(ring)
                    if box:
                        _, bx, by, ux, uy, a, b = box
                        city.extend((round(bx, 1), round(by, 1), round(math.atan2(uy, ux), 3), round(a, 1), round(b, 1), round(height, 1)))
                        stats["bangunan di luar taman"] += 1

    # ---- ground: height above the water, and what covers it ------------------
    CELL, (X0, Y0, X1, Y1) = 1.0, park["land"]
    gw, gh = int((X1 - X0) / CELL), int((Y1 - Y0) / CELL)
    px = lambda p: ((p[0] - X0) / CELL, (Y1 - p[1]) / CELL)
    pairs = lambda f: list(zip(f[::2], f[1::2]))

    def raster(*shapes):
        im = Image.new("L", (gw, gh))
        g = ImageDraw.Draw(im)
        for kind, pts, *more in shapes:
            q = [px(p) for p in pts]
            if kind == "fill":
                g.polygon(q, fill=255)
            else:
                g.line(q, fill=255, width=max(1, round(more[0])), joint="curve")
        return np.asarray(im) > 0

    far = lambda m: ndimage.distance_transform_edt(~m) * CELL
    water = raster(("fill", lake), *(("fill", pairs(p)) for p in ponds))
    xs = X0 + (np.arange(gw) + 0.5) * CELL
    ys = Y1 - (np.arange(gh) + 0.5) * CELL
    gx, gy = np.meshgrid(xs, ys)
    step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    base = np.zeros_like(gx) + park["levels"][0][1]
    for (xa, ha), (xb, hb) in zip(park["levels"], park["levels"][1:]):
        base = np.where(gx >= xa, ha + (hb - ha) * step(xa, xb, gx), base)
    dry = far(water)
    near_lake = raster(("fill", lake))
    rim = park["rim"]
    bank = np.where(far(near_lake) < 60, step(rim["deck"] + 0.5, rim["top"], dry), step(0, 9, dry))
    height = np.where(water, -1.6, rim["height"] + (base - rim["height"]) * bank)
    # Grass terraces on the east shore: three level steps joined by short slopes.
    for t in park["terraces"]:
        (x0, x1), (y0, y1), (h0, h1) = t["x"], t["y"], t["h"]
        u = np.clip((gx - x0) / (x1 - x0), 0, 1) * t["steps"]
        stair = h0 + (h1 - h0) * (np.floor(u) + step(0.45, 1.0, u - np.floor(u))) / t["steps"]
        blend = step(y0 - 7, y0, gy) * (1 - step(y1, y1 + 7, gy)) * step(x0 - 3, x0, gx) * (1 - step(x1 + 8, x1 + 26, gx)) * ~water
        height = height * (1 - blend) + np.minimum(stair, h1) * blend
    height = np.where(water, height, ndimage.gaussian_filter(height, 0.8))
    height = np.where(water, -1.6, height)
    # Hollows below buildings that stand on their own floor.
    for pit in park.get("pits", []):
        x0, y0, x1, y1 = pit["box"]
        height = np.where((gx > x0) & (gx < x1) & (gy > y0) & (gy < y1), pit["h"], height)
    (home / "land.bin").write_bytes(np.clip(np.round((height + 2) * 1000), 0, 65535).astype("<u2").tobytes())

    # ---- trees: wherever the map leaves room --------------------------------
    border_px = raster(("fill", border))
    built = raster(*(("fill", pairs(h["ring"])) for h in houses))
    boxes = []
    for i in range(0, len(city), 6):
        x, y, turn, a, b, _ = city[i:i + 6]
        c, s = math.cos(turn), math.sin(turn)
        boxes.append(("fill", [(x + u * a * c - v * b * s, y + u * a * s + v * b * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]))
    street = raster(*(("line", pairs(w["pts"]), w["width"] + 1) for w in ways))
    path = raster(*(("line", pairs(p["pts"]), 4) for p in paths))
    ring_of = lambda s: s["ring"] if "ring" in s else [(s["round"][0] + s["round"][2] * math.cos(k / 24 * math.tau), s["round"][1] + s["round"][2] * math.sin(k / 24 * math.tau)) for k in range(24)]
    kept = raster(*(("fill", ring_of(s)) for s in park["open"]))
    taken = water | built | street | path | kept | raster(*boxes)
    woods = [("fill", [to(p) for p in g]) for e in nature.values() if e.get("tags", {}).get("landuse") == "forest" for g in rings_of(e)]
    in_wood = raster(*woods) if woods else np.zeros((gh, gw), bool)
    room, shore = far(taken), far(near_lake)
    rng, grid, trees = random.Random(1975), {}, []

    def near(x, y, r):
        gx, gy = int(x // 12), int(y // 12)
        return any((x - a) ** 2 + (y - b) ** 2 < max(r, s) ** 2 for i in range(gx - 1, gx + 2) for j in range(gy - 1, gy + 2) for a, b, s in grid.get((i, j), ()))

    # 0 rain tree, 1 round broadleaf, 2 tall oval, 3 coconut, 4 royal palm, 5 columnar, 6 small ornamental
    TALL = {0: (17, 27), 1: (11, 21), 2: (15, 25), 3: (10, 17), 4: (9, 14), 5: (9, 16), 6: (3, 6)}
    GAP = {0: 11.5, 1: 7.4, 2: 7.2, 3: 4.6, 4: 6.0, 5: 4.0, 6: 4.2}
    for _ in range(280000):
        x, y = rng.uniform(X0 + 2, X1 - 2), rng.uniform(Y0 + 2, Y1 - 2)
        iy, ix = int((Y1 - y) / CELL), int((x - X0) / CELL)
        own, free = border_px[iy, ix], room[iy, ix]
        if free < 1.6 or shore[iy, ix] < rim["clear"] or not own and rng.random() < 0.55:
            continue
        pick = rng.random()
        if own:
            kind = 0 if pick < 0.26 and free > 3 else 1 if pick < 0.6 else 2 if pick < 0.82 else 3 if pick < 0.88 else 4 if pick < 0.9 else 5 if pick < 0.93 else 6
        else:
            kind = 1 if pick < 0.5 else 2 if pick < 0.68 else 3 if pick < 0.86 else 6
        lo, hi = TALL[kind]
        height_m = rng.uniform(lo, hi) * (1 if own else 0.66)
        gap = GAP[kind] * (0.8 if in_wood[iy, ix] else 1) * (0.55 + 0.45 * height_m / ((lo + hi) / 2))
        if near(x, y, gap):
            continue
        grid.setdefault((int(x // 12), int(y // 12)), []).append((x, y, gap))
        trees.extend((round(x, 1), round(y, 1), kind, round(height_m, 1)))
    level = lambda x, y: float(height[min(gh - 1, max(0, int((Y1 - y) / CELL))), min(gw - 1, max(0, int((x - X0) / CELL)))])
    trees = let_sun_in(trees, park.get("sunlit", []), level)
    if "sight" in park:
        trees = match_photo(trees, park["sight"], level)
    stats["pohon"] = len(trees) // 4

    # Red: paving. Green: shade and leaf litter below trees. Blue: worn or planted ground beside buildings and paths.
    shade = np.zeros((gh, gw), "f4")
    for i in range(0, len(trees), 4):
        x, y, kind, tall = trees[i:i + 4]
        r = {0: 0.55, 1: 0.33, 2: 0.3}.get(kind, 0.12) * tall
        iy, ix, k = (Y1 - y) / CELL, (x - X0) / CELL, int(r) + 2
        a, b, c, d = max(0, int(iy) - k), min(gh, int(iy) + k), max(0, int(ix) - k), min(gw, int(ix) + k)
        yy, xx = np.mgrid[a:b, c:d]
        shade[a:b, c:d] = np.maximum(shade[a:b, c:d], np.clip(1.15 - np.hypot(yy + 0.5 - iy, xx + 0.5 - ix) / max(r, 0.5), 0, 1))
    plaza = raster(*(("fill", ring_of(s)) for s in park["paved"]))
    paved = ndimage.gaussian_filter((plaza & ~water).astype("f4"), 0.5)
    worn = np.clip(1 - far(built | path) / 5, 0, 1)
    for s in park.get("worn", []):
        worn = np.maximum(worn, s["by"] * ndimage.gaussian_filter(raster(("fill", ring_of(s))).astype("f4"), 4))
    Image.fromarray((np.stack([paved, shade, worn], -1) * 255).astype("u1")).save(home / "land.png")

    out = home / "park.json"
    out.write_text(json.dumps({
        "origin": film["origin"], "lake": flat(lake), "islands": islands, "ponds": ponds, "border": flat(border),
        "land": [X0, Y0, X1, Y1, gw, gh], "roads": ways, "paths": paths, "cable": cable, "rail": rail, "houses": houses, "city": city, "trees": trees,
        "credit": "Data peta © OpenStreetMap contributors (ODbL)",
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    print(dict(stats), f"{len(islands)} pulau, {len(ways)} jalan, {len(paths)} jalan kaki, {len(ponds)} kolam lain")
    for f in (out, home / "land.bin", home / "land.png"):
        print(f"{f.relative_to(ROOT)}: {f.stat().st_size / 1e6:.1f} MB")
    return lake, islands


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    build(sys.argv[1])
