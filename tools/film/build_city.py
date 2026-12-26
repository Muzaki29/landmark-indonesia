"""Turn raw OpenStreetMap downloads into the compact city file a film loads.

    python -X utf8 tools/film/build_city.py pgc

Reads  film/<id>/film.json and artifacts/film/<id>/osm/*.json
Writes artifacts/film/<id>/city.json and ground.png

Coordinates are metres from the film origin: x east, y north, z up. They are
stored as integers in decimetres. OpenStreetMap supplies positions, outlines,
road classes and a few heights. Missing heights, roof shapes, trees and lamps
are estimates, seeded by the OSM id so every build gives the same city.
"""

from __future__ import annotations

import heapq
import json
import math
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# class: (code, metres per lane, default lanes). Codes are shared with roads.ts.
ROAD = {
    "motorway": (0, 3.6, 3), "motorway_link": (0, 3.8, 1),
    "trunk": (1, 3.4, 3), "trunk_link": (1, 3.6, 1),
    "primary": (2, 3.3, 2), "primary_link": (2, 3.6, 1),
    "secondary": (2, 3.2, 2), "secondary_link": (2, 3.4, 1),
    "tertiary": (3, 3.2, 2), "tertiary_link": (3, 3.4, 1),
    "unclassified": (4, 2.7, 2), "residential": (4, 2.6, 2),
    "living_street": (5, 3.0, 1), "service": (6, 3.6, 1),
    "busway": (7, 3.7, 1),
    "footway": (8, 2.0, 1), "path": (8, 1.6, 1), "pedestrian": (8, 4.0, 1), "cycleway": (8, 2.0, 1),
    "steps": (9, 2.0, 1),
}
RAIL = {"light_rail": 10, "rail": 11}
MAJOR = {0, 1, 2, 3, 7}
STOREY = 3.4


def number(value):
    try:
        return float(str(value).replace(",", ".").split(";")[0].replace("m", "").strip())
    except (TypeError, ValueError):
        return None


def area(ring):
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))


def tidy(ring, eps=0.35):
    """Drop the closing point, near-duplicates and points on a straight wall."""
    if len(ring) > 1 and math.dist(ring[0], ring[-1]) < 0.05:
        ring = ring[:-1]
    out = []
    for p in ring:
        if not out or math.dist(out[-1], p) > eps:
            out.append(p)
    if len(out) > 1 and math.dist(out[0], out[-1]) <= eps:
        out.pop()
    changed = True
    while changed and len(out) > 3:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            base = math.dist(a, c)
            off = abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / base if base > 1e-6 else 0
            if off < 0.12:
                out.pop(i)
                changed = True
                break
    return out


def with_holes(ring, holes):
    """Join courtyards to an outline by a cut, so one ring describes both. The cut lies inside the solid part."""
    for hole in holes:
        hole = hole if area(hole) < 0 else hole[::-1]
        i, j = min(((i, j) for i in range(len(ring)) for j in range(len(hole))), key=lambda k: math.dist(ring[k[0]], hole[k[1]]))
        ring = ring[:i + 1] + hole[j:] + hole[:j + 1] + ring[i:]
    return ring


def oriented_box(ring):
    """Smallest rectangle around a ring: (area, cx, cy, ux, uy, half long, half short)."""
    best = None
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        length = math.hypot(bx - ax, by - ay)
        if length < 0.8:
            continue
        ux, uy = (bx - ax) / length, (by - ay) / length
        a = [x * ux + y * uy for x, y in ring]
        b = [-x * uy + y * ux for x, y in ring]
        w, h = max(a) - min(a), max(b) - min(b)
        if best is None or w * h < best[0]:
            ca, cb = (max(a) + min(a)) / 2, (max(b) + min(b)) / 2
            best = (w * h, ca * ux - cb * uy, ca * uy + cb * ux, ux, uy, w / 2, h / 2)
    if best and best[6] > best[5]:
        s, cx, cy, ux, uy, a, b = best
        best = (s, cx, cy, -uy, ux, b, a)
    return best


def guess_height(tags, size, seed):
    """Height in metres, and whether OpenStreetMap actually states it."""
    stated = number(tags.get("height"))
    if stated:
        return stated, True
    levels = number(tags.get("building:levels"))
    if levels:
        return max(3.2, levels * STOREY + 0.6), True
    r = random.Random(seed).random()
    if size < 35:
        return 2.8 + r, False
    if size < 160:
        return (3.6 if r < 0.42 else 6.9 if r < 0.93 else 10.0) + (r * 7 % 1) * 0.5, False
    if size < 600:
        return (4.2 if r < 0.25 else 7.6 if r < 0.7 else 11.2 if r < 0.92 else 14.4) + (r * 7 % 1) * 0.6, False
    if size < 2500:
        return 7.5 + r * 8.5, False
    return 9.0 + r * 6.0, False


def building_kind(tags, size, height, road_gap):
    """0 house, 1 shophouse, 2 office or large shop, 3 tower, 4 shed, 5 place of worship."""
    b = tags.get("building")
    if tags.get("amenity") == "place_of_worship" or b in ("mosque", "church", "temple"):
        return 5
    if b in ("industrial", "warehouse", "hangar") or size > 3500 and height < 16:
        return 4
    if height > 34:
        return 3
    if b in ("office", "commercial", "retail", "hospital", "government", "hotel", "university") and size > 300 or size > 900:
        return 2
    if road_gap < 26 and size > 45:
        return 1
    return 0


def crossings(seg, segs):
    """Indices of segments in `segs` that properly cross `seg` (numpy arrays)."""
    import numpy as np

    a, b = np.array(seg[0]), np.array(seg[1])
    c, d = segs[:, 0:2], segs[:, 2:4]
    cross = lambda o, p, q: (p[..., 0] - o[..., 0]) * (q[..., 1] - o[..., 1]) - (p[..., 1] - o[..., 1]) * (q[..., 0] - o[..., 0])
    s1, s2 = cross(a, b, c), cross(a, b, d)
    s3, s4 = cross(c, d, a), cross(c, d, b)
    return ((s1 * s2 < -1e-6) & (s3 * s4 < -1e-6)).nonzero()[0]


def ramp_heights(raised, neighbours, slope=0.055):
    """Spread bridge deck heights down the connected roads at a drivable slope."""
    z = dict(raised)
    queue = [(-h, n) for n, h in raised.items()]
    heapq.heapify(queue)
    while queue:
        h, n = heapq.heappop(queue)
        h = -h
        if h < z.get(n, 0) - 1e-6:
            continue
        for m, length in neighbours.get(n, ()):
            nh = h - slope * length
            if nh > z.get(m, 0) + 0.05:
                z[m] = nh
                heapq.heappush(queue, (-nh, m))
    return z


def split_links(ways):
    """Cut directed major roads at junctions: the graph the traffic simulation drives on."""
    degree = Counter()
    for w in ways:
        for n in w["nodes"]:
            degree[n] += 1
        degree[w["nodes"][0]] += 1
        degree[w["nodes"][-1]] += 1
    links = []
    for w in ways:
        start = 0
        for i in range(1, len(w["nodes"])):
            if i == len(w["nodes"]) - 1 or degree[w["nodes"][i]] > 1:
                links.append({**w, "nodes": w["nodes"][start:i + 1], "pts": w["pts"][start:i + 1]})
                start = i
    # Join a link to its only successor when nothing else meets there.
    outs, ins = defaultdict(list), defaultdict(list)
    for l in links:
        outs[l["nodes"][0]].append(l)
        ins[l["nodes"][-1]].append(l)
        if not l["oneway"]:
            outs[l["nodes"][-1]].append(l)
            ins[l["nodes"][0]].append(l)
    dead = set()
    for l in links:
        if id(l) in dead:
            continue
        while True:
            end = l["nodes"][-1]
            nxt = [x for x in outs[end] if id(x) not in dead and x is not l]
            if len(nxt) != 1 or len(ins[end]) != (1 if l["oneway"] else 2):
                break
            n = nxt[0]
            if n["nodes"][0] != end or (n["cls"], n["lanes"], n["oneway"]) != (l["cls"], l["lanes"], l["oneway"]):
                break
            if n["nodes"][-1] == l["nodes"][0]:
                break
            l["nodes"] = l["nodes"] + n["nodes"][1:]
            l["pts"] = l["pts"] + n["pts"][1:]
            for table, node in ((ins, n["nodes"][-1]), (outs, n["nodes"][-1])):
                table[node] = [l if x is n else x for x in table[node]]
            dead.add(id(n))
    return [l for l in links if id(l) not in dead]


def resample(pts, step):
    """Points every `step` metres along a polyline, with the local direction."""
    out, carry = [], step / 2
    for a, b in zip(pts, pts[1:]):
        length = math.dist(a[:2], b[:2])
        if length < 1e-6:
            continue
        dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        s = carry
        while s < length:
            t = s / length
            out.append((a[0] + dx * s, a[1] + dy * s, a[2] + (b[2] - a[2]) * t, dx, dy))
            s += step
        carry = s - length
    return out


def build(film_id):
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage

    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    CELL = float(film.get("cell", 1.0))
    home = ROOT / "artifacts" / "film" / film_id
    lat0, lon0 = film["origin"]
    south, west, north, east = film["box"]
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110574
    to_m = lambda p: ((p["lon"] - lon0) * kx, (p["lat"] - lat0) * ky)
    x0, y0 = (west - lon0) * kx, (south - lat0) * ky
    x1, y1 = (east - lon0) * kx, (north - lat0) * ky
    inside = lambda x, y, pad=0: x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad
    dm = lambda v: int(round(v * 10))

    def load(pattern):
        found = {}
        for f in sorted((home / "osm").glob(pattern)):
            for e in json.loads(f.read_text(encoding="utf8"))["elements"]:
                found[(e["type"], e["id"])] = e
        return found

    # ---- roads and rails -------------------------------------------------
    ways, segs, seg_way = [], [], []
    for (_, wid), e in sorted(load("roads.json").items()):
        t, g = e.get("tags", {}), e.get("geometry")
        if not g or len(g) < 2:
            continue
        pts = [to_m(p) for p in g]
        if not any(inside(*p) for p in pts):
            continue
        hw, rw = t.get("highway"), t.get("railway")
        layer = int(number(t.get("layer")) or 0)
        if hw in ROAD:
            code, per_lane, lanes = ROAD[hw]
            lanes = int(number(t.get("lanes")) or lanes)
            oneway = t.get("oneway") in ("yes", "1", "true") or hw in ("motorway", "busway")
            width = number(t.get("width")) if code in MAJOR else None
            width = width if width and width >= lanes * 2.6 else lanes * per_lane
        elif rw in RAIL:
            code, lanes, oneway, width = RAIL[rw], 1, True, 4.4
        elif t.get("aeroway") in ("runway", "taxiway"):
            code, lanes, oneway, width = 12, 1, False, 45 if t["aeroway"] == "runway" else 18
        else:
            continue
        indoor = t.get("tunnel") in ("yes", "building_passage") or layer < 0
        ways.append({
            "id": wid, "cls": code, "lanes": lanes, "oneway": oneway, "width": width, "pts2": pts,
            "nodes": e["nodes"], "bridge": bool(t.get("bridge")), "layer": layer, "indoor": indoor,
            "name": t.get("name", ""), "crossing": t.get("footway") == "crossing",
        })
        if code <= 7 or code >= 10:
            for a, b in zip(pts, pts[1:]):
                segs.append((*a, *b))
                seg_way.append(len(ways) - 1)
    segs, seg_way = np.array(segs), np.array(seg_way)

    raised, neighbours = {}, defaultdict(list)
    for i, w in enumerate(ways):
        if w["cls"] in MAJOR and not w["indoor"]:
            for a, b, p, q in zip(w["nodes"], w["nodes"][1:], w["pts2"], w["pts2"][1:]):
                d = math.dist(p, q)
                neighbours[a].append((b, d))
                neighbours[b].append((a, d))
        if not w["bridge"]:
            continue
        if w["cls"] in (10, 11):
            deck = 12.5
        elif w["cls"] in (8, 9):
            deck = 6.2
        else:
            # A bridge over a canal stays level; a flyover crosses another road or rail.
            over = [j for a, b in zip(w["pts2"], w["pts2"][1:]) for j in seg_way[crossings((a, b), segs)] if j != i]
            if not any(ways[j]["layer"] < w["layer"] and not ways[j]["indoor"] for j in over):
                continue
            deck = 6.8 * max(1, w["layer"])
        w["deck"] = deck
        for n in w["nodes"]:
            raised[n] = max(raised.get(n, 0), deck)
    road_raised = {n: h for w in ways if w.get("deck") and w["cls"] in MAJOR for n in w["nodes"] for h in [w["deck"]]}
    z = ramp_heights(road_raised, neighbours)
    for w in ways:
        if w["cls"] in MAJOR:
            heights = [z.get(n, 0) for n in w["nodes"]]
        elif w.get("deck") and w["cls"] in (10, 11, 8):
            heights = [w["deck"]] * len(w["nodes"])
        elif w["cls"] == 9:  # stairs climb to whichever end meets a footbridge
            ends = [raised.get(w["nodes"][0], 0), raised.get(w["nodes"][-1], 0)]
            total = sum(math.dist(a, b) for a, b in zip(w["pts2"], w["pts2"][1:])) or 1
            run, heights = 0, [ends[0]]
            for a, b in zip(w["pts2"], w["pts2"][1:]):
                run += math.dist(a, b)
                heights.append(ends[0] + (ends[1] - ends[0]) * run / total)
        else:
            heights = [0] * len(w["nodes"])
        w["pts"] = [(p[0], p[1], h) for p, h in zip(w["pts2"], heights)]

    # ---- occupancy grid: where buildings, roads and water already are -----
    gw, gh = int((x1 - x0) / CELL) + 1, int((y1 - y0) / CELL) + 1
    px = lambda p: ((p[0] - x0) / CELL, (y1 - p[1]) / CELL)
    road_img, major_img = Image.new("L", (gw, gh)), Image.new("L", (gw, gh))
    rd, md = ImageDraw.Draw(road_img), ImageDraw.Draw(major_img)
    for w in ways:
        if w["indoor"]:
            continue
        line = [px(p) for p in w["pts2"]]
        rd.line(line, fill=255, width=max(1, round(w["width"] / CELL) + (2 if w["cls"] in MAJOR else 0)), joint="curve")
        if w["cls"] in (1, 2, 3):
            md.line(line, fill=255, width=max(1, round(w["width"] / CELL)), joint="curve")
    gap = ndimage.distance_transform_edt(np.asarray(major_img) == 0).astype("float32") * CELL
    road_mask = np.asarray(road_img) > 0

    # ---- water and greenery ------------------------------------------------
    water_img, green_img = Image.new("L", (gw, gh)), Image.new("L", (gw, gh))
    wd, gd = ImageDraw.Draw(water_img), ImageDraw.Draw(green_img)
    rivers, greens = [], []
    for source in ("nature.json", "extra.json"):
        for (kind, _), e in sorted(load(source).items()):
            t, g = e.get("tags", {}), e.get("geometry")
            rings = [g] if g else [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
            for ring in rings:
                pts = [to_m(p) for p in ring]
                if not any(inside(*p, 200) for p in pts):
                    continue
                if t.get("waterway"):
                    width = {"river": 26, "canal": 8, "stream": 4, "drain": 2.5, "ditch": 1.5}.get(t["waterway"], 3)
                    if t["waterway"] == "river" and "wung" not in t.get("name", ""):
                        width = 14
                    rivers.append((width, pts))
                    wd.line([px(p) for p in pts], fill=255, width=max(2, round(width / CELL)), joint="curve")
                elif t.get("natural") == "water" and len(pts) > 2:
                    wd.polygon([px(p) for p in pts], fill=255)
                elif len(pts) > 2 and (t.get("leisure") or t.get("natural") in ("wood", "scrub") or t.get("landuse") in ("grass", "cemetery", "forest", "recreation_ground")):
                    pitch = t.get("leisure") == "pitch"
                    greens.append((pts, 0.15 if pitch else 1.0))
                    gd.polygon([px(p) for p in pts], fill=150 if pitch else 255)
    water = np.asarray(water_img) > 0

    # ---- buildings ---------------------------------------------------------
    boxes, polys, stats = [], [], Counter()
    box_ids, poly_ids = [], []
    skip = set(film.get("modelled", {}))
    modelled = {}
    solid = Image.new("L", (gw, gh))
    sd = ImageDraw.Draw(solid)
    for (kind, bid), e in sorted(load("buildings_*.json").items()):
        t = e.get("tags", {})
        rings = [e["geometry"]] if e.get("geometry") else [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry") and m["geometry"][0] == m["geometry"][-1]]
        for ring in rings:
            pts = tidy([to_m(p) for p in ring])
            if len(pts) < 3 or not inside(*pts[0]):
                continue
            size = area(pts)
            if size < 0:
                pts, size = pts[::-1], -size
            if f"{kind}/{bid}" in skip:
                modelled[f"{kind}/{bid}"] = [[round(x, 2), round(y, 2)] for x, y in pts]
                sd.polygon([px(p) for p in pts], fill=255)
                continue
            if size < 6 or t.get("building") in ("roof", "no") or t.get("layer", "0").startswith("-"):
                continue
            yards = [tidy([to_m(p) for p in m["geometry"]]) for m in e.get("members", []) if m.get("role") == "inner" and m.get("geometry")] if len(rings) == 1 else []
            yards = [y for y in yards if len(y) > 2 and abs(area(y)) > 60]
            seed = bid % 9973
            height, known = guess_height(t, size, bid)
            cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            ix, iy = int((cx - x0) / CELL), int((y1 - cy) / CELL)
            road_gap = float(gap[min(max(iy, 0), gh - 1), min(max(ix, 0), gw - 1)])
            use = building_kind(t, size, height, road_gap)
            sd.polygon([px(p) for p in pts], fill=255)
            stats["bangunan"] += 1
            stats["tinggi dari OSM" if known else "tinggi ditebak"] += 1
            box = oriented_box(pts)
            r = random.Random(bid + 1).random()
            pitched = not yards and box and size / box[0] > 0.86 and size < 520 and height < 9 and use in (0, 1, 5) and r < (0.86 if use == 0 else 0.35)
            if pitched:
                _, bx, by, ux, uy, a, b = box
                roof = 1 if r < 0.55 else 2  # 1 hip, 2 gable
                box_ids.append(kind[0] + str(bid))
                boxes.extend((dm(bx), dm(by), round(ux * 1000), round(uy * 1000), dm(a), dm(b), dm(height), roof, use, seed))
                stats["atap miring"] += 1
            else:
                poly_ids.append(kind[0] + str(bid))
                stats["halaman tengah"] += len(yards)
                polys.append([dm(height), use, seed, *[dm(v) for p in with_holes(pts, yards) for v in p]])
    solid_mask = np.asarray(solid) > 0

    # ---- trees, lamps, utility poles --------------------------------------
    rng = random.Random(7)
    built = ndimage.binary_dilation(solid_mask, iterations=1)
    blocked = built | road_mask | water
    free = lambda x, y: inside(x, y, -2) and not blocked[int((y1 - y) / CELL), int((x - x0) / CELL)]
    trees, lamps, poles = [], [], []

    def tree(x, y, kind, size):
        trees.extend((dm(x), dm(y), kind, dm(size)))

    for w in ways:
        if w["indoor"] or w["cls"] not in (0, 1, 2, 3, 4, 5):
            continue
        for x, y, h, dx, dy in resample(w["pts"], 11 if w["cls"] in (1, 2) else 17 if w["cls"] == 3 else 26):
            if h > 0.5 or w["cls"] in (4, 5) and rng.random() < 0.55:
                continue
            for side in (1, -1):
                off = w["width"] / 2 + 1.6 + rng.random() * 1.6
                tx, ty = x - dy * side * off, y + dx * side * off
                if free(tx, ty) and rng.random() < (0.72 if w["cls"] in (0, 1, 2) else 0.45):
                    tree(tx, ty, 1 if rng.random() < 0.1 else 0, 5.5 + rng.random() * 5)
        spacing = {0: 38, 1: 32, 2: 32, 3: 30, 4: 42, 5: 48}[w["cls"]]
        for k, (x, y, h, dx, dy) in enumerate(resample(w["pts"], spacing)):
            side = 1 if w["oneway"] or k % 2 == 0 else -1
            off = w["width"] / 2 + 0.7
            lamps.extend((dm(x - dy * side * off), dm(y + dx * side * off), dm(h), round(dy * side * 100), round(-dx * side * 100), w["cls"]))
    for pts, density in greens:
        size = abs(area(pts))
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        mask = Image.new("L", (gw, gh)) if False else None
        for _ in range(int(min(size, 200000) / 95 * density)):
            x, y = rng.uniform(min(xs), max(xs)), rng.uniform(min(ys), max(ys))
            if free(x, y) and green_img.getpixel((int((x - x0) / CELL), int((y1 - y) / CELL))) > 200:
                tree(x, y, 0, 6 + rng.random() * 6)
    for width, pts in rivers:
        if width < 8:
            continue
        for x, y, _, dx, dy in resample([(*p, 0) for p in pts], 7):
            for side in (1, -1):
                for row in (1.5, 7):
                    off = width / 2 + row + rng.random() * 4
                    tx, ty = x - dy * side * off, y + dx * side * off
                    if free(tx, ty) and rng.random() < 0.7:
                        tree(tx, ty, 1 if rng.random() < 0.22 else 0, 6 + rng.random() * 6)
    for _ in range(60000):
        x, y = rng.uniform(x0 + 3, x1 - 3), rng.uniform(y0 + 3, y1 - 3)
        if free(x, y) and rng.random() < 0.42:
            tree(x, y, 1 if rng.random() < 0.16 else 0, 3.5 + rng.random() * 5.5)
    for w in ways:
        if w["cls"] not in (3, 4, 5) or w["indoor"] or min(math.hypot(*p) for p in w["pts2"]) > 650:
            continue
        run = []
        for x, y, h, dx, dy in resample(w["pts"], 30):
            off = w["width"] / 2 + 0.9
            run.extend((dm(x + dy * off), dm(y - dx * off)))
        if len(run) >= 4:
            poles.append(run)

    # ---- power lines and masts --------------------------------------------
    pylons, masts = [], []
    for (kind, _), e in sorted(load("extra.json").items()):
        t = e.get("tags", {})
        if t.get("power") == "line":
            pts = [to_m(p) for p in e["geometry"]]
            if any(inside(*p, 900) for p in pts):
                pylons.append([dm(v) for p in pts for v in p])
        elif t.get("man_made") in ("mast", "tower", "communications_tower") and kind == "node":
            masts.extend((*(dm(v) for v in to_m(e)), dm(number(t.get("height")) or 40)))

    # ---- traffic graph -----------------------------------------------------
    signals = {bid for (kind, bid), e in load("extra.json").items() if e.get("tags", {}).get("highway") == "traffic_signals"}
    drive = [w for w in ways if w["cls"] in MAJOR and not (w["indoor"] and w["cls"] != 7)]
    links = split_links([{"nodes": w["nodes"], "pts": w["pts"], "cls": w["cls"], "lanes": w["lanes"], "oneway": w["oneway"], "width": w["width"], "indoor": w["indoor"]} for w in drive])
    index = {}
    for l in links:
        for n in (l["nodes"][0], l["nodes"][-1]):
            index.setdefault(n, len(index))
    link_rows = [[index[l["nodes"][0]], index[l["nodes"][-1]], l["cls"], l["lanes"], int(l["oneway"]), dm(l["width"]),
                  int(any(n in signals for n in l["nodes"][-3:])), int(l["indoor"]),
                  *[dm(v) for p in l["pts"] for v in p]] for l in links]

    # ---- ground map: red greenery, green water, blue density of building ---
    scale = 2048 / max(gw, gh)
    size = (round(gw * scale), round(gh * scale))
    soft = lambda arr, r: np.asarray(Image.fromarray((ndimage.gaussian_filter(arr.astype("float32"), r) * 255).clip(0, 255).astype("uint8")).resize(size, Image.BILINEAR))
    green = np.maximum(np.asarray(green_img).astype("float32") / 255, ndimage.binary_dilation(water, iterations=9) * 0.8)
    Image.fromarray(np.dstack([soft(green, 1.5), soft(water, 0.8), soft(solid_mask, 14)])).save(home / "ground.png", optimize=True)

    city = {
        "origin": film["origin"], "bounds": [round(v, 1) for v in (x0, y0, x1, y1)],
        "count": stats["bangunan"], "stats": dict(stats), "modelled": modelled,
        "boxes": boxes, "polys": polys, "boxIds": box_ids, "polyIds": poly_ids,
        "roads": [[w["cls"], w["lanes"], int(w["oneway"]), dm(w["width"]), int(w["indoor"]) | 2 * int(w["crossing"]) | 4 * int(bool(w.get("deck"))),
                   *[dm(v) for p in w["pts"] for v in p]] for w in ways],
        "rivers": [[dm(w), *[dm(v) for p in pts for v in p]] for w, pts in rivers],
        "trees": trees, "lamps": lamps, "poles": poles, "pylons": pylons, "masts": masts,
        "links": link_rows,
        "credit": "Data peta © OpenStreetMap contributors (ODbL)",
    }
    out = home / "city.json"
    out.write_text(json.dumps(city, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    print(dict(stats))
    print(f"{len(ways)} jalan, {len(links)} ruas lalu lintas, {len(trees) // 4} pohon, {len(lamps) // 6} lampu, {len(pylons)} jalur listrik")
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    build(sys.argv[1])
