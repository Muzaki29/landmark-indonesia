"""Shrink the OpenStreetMap extract of TMII into the small file the stamp game draws its miniature from.

Input:  artifacts/film/tmii/park.json and artifacts/film/tmii/osm/*.json (made by tools/film).
Output: src/stamps/park.json. Lengths are decimetres, x to the east and y to the north of ORIGIN.

    python tools/stamps/build_map.py
"""
import glob
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.join(ROOT, 'artifacts', 'film', 'tmii')
TARGET = os.path.join(ROOT, 'src', 'stamps', 'park.json')
ORIGIN = (-6.3024, 106.8951)
PARK = 28834489
WEST = -935  # the entrance road west of here has nothing to look for
TREES = 1900

# Way ids of the footprints that make each museum recognisable from above.
MUSEUMS = {
    'penerangan': [197726847],
    'pusaka': [196953677],
    'batik': [503075874],
    'keprajuritan': [196953666, 508601125],
    'transportasi': [196953680, 509139225],
    'prangko': [197130120, 197130122, 197130124],
    'iptek': [1145138576],
    'hakka': [439092014],
    'listrik': [197130114],
    'istiqlal': [196953665],
    'indonesia': [432786731],
    # OpenStreetMap has this building without a name. The fire station on the map of the city stands here,
    # and the museum shares that station.
    'damkar': [301440112],
}

# Well-known buildings that get their own shape too, so that the park is recognised at a glance.
LANDMARKS = {
    'keong': [197150654],
    'istana': [496878076],
    'sasono': [197150651],
    'teater': [503075870],
    'masjid': [197149861],
    'menara': [197150658],
}

# Other places a player can tap by mistake: OpenStreetMap id -> name on the page.
PLACES = {
    432786733: 'Museum Purna Bhakti Pertiwi', 432786734: 'Graha Lukisan', 461284320: 'Gerbang 3', 4245947889: 'Tugu Api Pancasila',
    197150651: 'Sasono Utomo', 197150654: 'Keong Emas', 197150652: 'Sasono Langen Budoyo', 127212636: 'Sasana Kriya',
    197150657: 'Sasono Adiguno', 197150653: 'Galeri Seni Kontemporer', 461292665: 'Taman Mini Borobudur',
    197149861: 'Masjid Pangeran Diponegoro', 197149857: 'Gereja Katolik Santa Catharina', 197149859: 'Gereja Protestan Haleluya',
    197149862: 'Pura Penataran Agung Kertabumi', 503075871: 'Wihara Arya Dwipa Arama', 503075870: 'Teater Tanah Airku',
    197150658: 'Menara Pandang Saujana', 197726848: 'Museum Asmat', 301440105: 'Dunia Air Tawar', 196953678: 'Dunia Serangga',
    127212978: 'Sasana Adirasa', 501924239: 'Kapal Banten', 501924204: 'Kapal Pinisi', 11425947008: 'Patung Gajah Mada',
    127212984: 'Restoran Caping Gunung', 496878076: 'Istana Anak Indonesia', 197137831: 'Hostel Desa Wisata',
    197130111: 'Museum Komodo', 197726849: 'Taman Burung', 301440100: 'Taman Burung', 1145138578: 'Tugu Persahabatan Negara Non-Blok',
    153303422: 'Museum Minyak dan Gas Bumi', 1314805521: 'Gerbang 4', 121197924: 'Telaga Mina', 498466423: 'Gedung Parkir',
    127212638: 'Stasiun Skylift A', 153303417: 'Stasiun Skylift B', 127212750: 'Stasiun Skylift C', 127212641: 'Graha Wisata',
    498458536: 'Anjungan Bengkulu', 197726835: 'Anjungan Jambi', 127212982: 'Anjungan DKI Jakarta', 197726840: 'Anjungan Kepulauan Riau',
    197726842: 'Anjungan Sumatera Selatan', 197150650: 'Anjungan Lampung', 197726841: 'Anjungan Sumatera Barat',
    503075865: 'Anjungan Jawa Barat', 197726843: 'Anjungan Sumatera Utara', 503075866: 'Anjungan Jawa Tengah', 197726833: 'Anjungan Aceh',
    503075868: 'Anjungan Yogyakarta', 197726837: 'Anjungan Kalimantan Barat', 503075867: 'Anjungan Jawa Timur', 508852219: 'Anjungan Bali',
    1315688973: 'Anjungan Kalimantan Selatan', 498462980: 'Anjungan Nusa Tenggara Barat', 498463005: 'Anjungan Kalimantan Timur',
    508852206: 'Anjungan Nusa Tenggara Timur', 127212753: 'Anjungan Maluku', 508852202: 'Anjungan Sulawesi Selatan',
    127212749: 'Anjungan Kalimantan Tengah', 127212752: 'Anjungan Sulawesi Utara', 127212979: 'Anjungan Sulawesi Tenggara',
    127212974: 'Anjungan Sulawesi Tengah',
}


def pairs(flat):
    return list(zip(flat[0::2], flat[1::2]))


def metres(point):
    return ((point['lon'] - ORIGIN[1]) * 111320 * math.cos(math.radians(ORIGIN[0])), (point['lat'] - ORIGIN[0]) * 110574)


def inside(point, ring):
    x, y = point
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def simplify(line, tolerance):
    """Douglas-Peucker: drop points that sit closer to the line than the tolerance."""
    if len(line) < 3:
        return line
    (x1, y1), (x2, y2) = line[0], line[-1]
    length = math.hypot(x2 - x1, y2 - y1)
    far, at = 0, 0
    for index, (x, y) in enumerate(line[1:-1], 1):
        away = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length if length else math.hypot(x - x1, y - y1)
        if away > far:
            far, at = away, index
    if far <= tolerance:
        return [line[0], line[-1]]
    return simplify(line[:at + 1], tolerance)[:-1] + simplify(line[at:], tolerance)


def closed(ring, tolerance):
    """Simplify a ring, return it open (first point not repeated) and counter-clockwise."""
    ring = ring[:-1] if ring[0] == ring[-1] else ring
    start = max(range(len(ring)), key=lambda i: math.dist(ring[i], ring[0]))
    out = simplify(ring[:start + 1], tolerance)[:-1] + simplify(ring[start:] + ring[:1], tolerance)[:-1]
    area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(out, out[1:] + out[:1]))
    return out if area > 0 else out[::-1]


def cut_west(ring, west):
    """Keep the part of a ring east of a line that runs north-south."""
    out = []
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if x1 >= west:
            out.append((x1, y1))
        if (x1 >= west) != (x2 >= west):
            out.append((west, y1 + (y2 - y1) * (west - x1) / (x2 - x1)))
    return out


def runs(line, ring, step=2.0):
    """The stretches of a line that lie inside a ring."""
    out, now = [], []
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        parts = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / step))
        for k in range(parts):
            point = (x1 + (x2 - x1) * k / parts, y1 + (y2 - y1) * k / parts)
            if inside(point, ring):
                now.append(point)
            elif now:
                out.append(now)
                now = []
    if now:
        out.append(now + ([line[-1]] if inside(line[-1], ring) else []))
    return [run for run in out if len(run) > 1]


def middle(ring):
    return sum(x for x, _ in ring) / len(ring), sum(y for _, y in ring) / len(ring)


def flat(points):
    return [round(value * 10) for point in points for value in point]


def near(point, ring, reach):
    """Is the point inside the ring, or closer to its edge than the reach?"""
    if inside(point, ring):
        return True
    x, y = point
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        long = (x2 - x1) ** 2 + (y2 - y1) ** 2
        along = max(0, min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / long)) if long else 0
        if math.hypot(x - x1 - along * (x2 - x1), y - y1 - along * (y2 - y1)) < reach:
            return True
    return False


def main():
    with open(os.path.join(SOURCE, 'park.json'), encoding='utf8') as file:
        park = json.load(file)
    shapes = {}
    for name in glob.glob(os.path.join(SOURCE, 'osm', '*.json')):
        with open(name, encoding='utf8') as file:
            for item in json.load(file)['elements']:
                if item['type'] == 'node':
                    shapes[item['id']] = [metres(item)]
                elif item.get('geometry'):
                    shapes[item['id']] = [metres(point) for point in item['geometry'] if point]

    border = cut_west(closed(shapes[PARK], 0.5), WEST)
    museums, landmarks = ({key: [closed(shapes[way], 0.35) for way in ways] for key, ways in group.items()}
                          for group in (MUSEUMS, LANDMARKS))
    taken = [ring for rings in [*museums.values(), *landmarks.values()] for ring in rings]

    houses = []
    for house in park['houses']:
        ring = pairs(house['ring'])
        at = middle(ring)
        if inside(at, border) and not any(inside(at, other) for other in taken):
            houses.append([round(house['height'] * 10), *flat(closed(ring, 0.6))])

    roads = [[round(road['width'] * 10), *flat(simplify(run, 0.8))]
             for road in park['roads'] for run in runs(pairs(road['pts']), border)]
    paths = [flat(simplify(run, 0.8)) for path in park['paths'] for run in runs(pairs(path['pts']), border)]
    ponds = [flat(closed(pairs(pond), 0.8)) for pond in park['ponds'] if inside(middle(pairs(pond)), border)]

    trees = [tuple(park['trees'][i:i + 4]) for i in range(0, len(park['trees']), 4)]
    trees = [tree for tree in trees if inside(tree[:2], border) and not any(near(tree[:2], ring, 9) for ring in taken)]
    trees = trees[::max(1, len(trees) // TREES)][:TREES]

    out = {
        'credit': '© OpenStreetMap contributors (ODbL)',
        'border': flat(border),
        'lake': flat(closed(pairs(park['lake']), 0.8)),
        'islands': [flat(closed(pairs(island['ring']), 0.8)) for island in park['islands']],
        'ponds': ponds,
        'roads': roads,
        'paths': paths,
        'rail': [flat(simplify(pairs(line), 0.8)) for line in park['rail']],
        'cable': [flat(simplify(pairs(line), 0.8)) for line in park['cable']],
        'houses': houses,
        'trees': [round(value * 10) for x, y, _, height in trees for value in (x, y, height)],
        'museums': {key: [flat(ring) for ring in rings] for key, rings in museums.items()},
        'landmarks': {key: [flat(ring) for ring in rings] for key, rings in landmarks.items()},
        'places': [[name, *flat([middle(shapes[key])])] for key, name in PLACES.items()],
    }
    with open(TARGET, 'w', encoding='utf8', newline='\n') as file:
        file.write(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'{os.path.getsize(TARGET) / 1024:.0f} KB', {key: len(value) for key, value in out.items()})


if __name__ == '__main__':
    main()
