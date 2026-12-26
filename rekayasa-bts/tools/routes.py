"""Follow the official street lists on the real road network.

Dishub publishes each route as an ordered list of street names. This finds the
shortest legal path (one-way streets respected) that uses those streets in that
order, so the line on the map is the road itself and not a sketch.
"""

from __future__ import annotations

import heapq
import math
from collections import defaultdict
from itertools import combinations

DRIVE = {"trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "unclassified", "residential", "living_street"}
# Leaving the listed street is possible (ramps, junctions) but expensive.
DETOUR = 5.0
# Metres per second at night, by class of road.
PACE = {"trunk": 13, "primary": 11, "secondary": 9, "tertiary": 7.5, "unclassified": 5.5, "residential": 4.5, "living_street": 3}
SMALL = {"residential": 2.0, "living_street": 4.0, "unclassified": 1.5}


class Network:
    def __init__(self, elements, to_m):
        self.xy, self.out, self.names = {}, defaultdict(list), defaultdict(set)
        for e in elements:
            t, g = e.get("tags", {}), e.get("geometry")
            kind = t.get("highway")
            if kind not in DRIVE or not g:
                continue
            name = t.get("name", "")
            pts = [to_m(p) for p in g]
            oneway = t.get("oneway") in ("yes", "1", "true") or t.get("junction") == "roundabout"
            back = t.get("oneway") == "-1"
            for a, b, p, q in zip(e["nodes"], e["nodes"][1:], pts, pts[1:]):
                self.xy[a], self.xy[b] = p, q
                d = math.dist(p, q)
                if not back:
                    self.out[a].append((b, d, name, kind))
                if back or not oneway:
                    self.out[b].append((a, d, name, kind))
                self.names[name].update((a, b))

    def near(self, x, y, names, reach=90):
        """Junctions of a street around a point, on both carriageways."""
        pool = [n for name in names for n in self.names[name] if math.dist(self.xy[n], (x, y)) < reach]
        if not pool:
            raise ValueError(f"tidak ada {names} di sekitar {x:.0f},{y:.0f}")
        return pool

    def follow(self, starts, ends, streets):
        """Cheapest path from any start to any end that uses `streets` (sets of accepted names) in order."""
        last, ends = len(streets) - 1, set(ends)
        best, came, queue = {(s, 0): 0.0 for s in starts}, {}, [(0.0, s, 0) for s in starts]
        while queue:
            cost, node, i = heapq.heappop(queue)
            if cost > best.get((node, i), math.inf):
                continue
            if node in ends and i == last:
                path, state = [node], (node, i)
                while state in came:
                    state = came[state]
                    path.append(state[0])
                return path[::-1], cost
            for to, d, name, kind in self.out[node]:
                steps = []
                if name in streets[i]:
                    steps.append((i, d))
                if i < last and name in streets[i + 1]:
                    steps.append((i + 1, d))
                for j, c in steps or [(i, d * DETOUR * SMALL.get(kind, 1.0))]:
                    state, c = (to, j), cost + c
                    if c < best.get(state, math.inf):
                        best[state] = c
                        came[state] = (node, i)
                        heapq.heappush(queue, (c, *state))
        raise ValueError(f"tidak ada jalur melewati {streets}")

    def quickest(self, start, limit):
        """Travel time in seconds from one junction, and the way back, at quiet-night speeds."""
        best, came, queue = {start: 0.0}, {}, [(0.0, start)]
        while queue:
            c, n = heapq.heappop(queue)
            if c > best[n]:
                continue
            for to, d, _, kind in self.out[n]:
                t = c + d / PACE.get(kind.removesuffix("_link"), 5) * (1.25 if kind.endswith("_link") else 1)
                if t < limit and t < best.get(to, math.inf):
                    best[to], came[to] = t, n
                    heapq.heappush(queue, (t, to))
        return came

    def guide(self, path, count=2):
        """The `count` points on a route that best keep a navigation app on it, and the share of the route it then follows."""
        run = [0.0]
        for a, b in zip(path, path[1:]):
            run.append(run[-1] + math.dist(self.xy[a], self.xy[b]))
        names = [next((n for to, _, n, _ in self.out[a] if to == b), "") for a, b in zip(path, path[1:])]
        edge = {pair: i for i, pair in enumerate(zip(path, path[1:]))}
        # Away from corners, so a phone cannot snap the point to the crossing street.
        stops = [0]
        for i in range(1, len(path) - 1):
            calm = all(names[j] == names[i] and names[i] for j in range(len(names)) if abs(run[j] - run[i]) < 55)
            if calm and run[i] - run[stops[-1]] > 240 and run[-1] - run[i] > 240:
                stops.append(i)
        stops.append(len(path) - 1)
        kept = {}
        for a in stops[:-1]:
            came = self.quickest(path[a], (run[-1] - run[a]) / 4.5 + 240)
            for b in stops:
                if b <= a:
                    continue
                n, same = path[b], 0.0
                while n in came:
                    i = edge.get((came[n], n))
                    if i is not None and a <= i < b:
                        same += run[i + 1] - run[i]
                    n = came[n]
                kept[a, b] = same if n == path[a] else 0.0
        end = stops[-1]
        pick = max(combinations(stops[1:-1], count), key=lambda c: sum(kept[p] for p in zip((0, *c), (*c, end))), default=())
        return [path[i] for i in pick], sum(kept[p] for p in zip((0, *pick), (*pick, end))) / run[-1]

    def street_of(self, path):
        """Street names along a path with their lengths, in travel order."""
        out = []
        for a, b in zip(path, path[1:]):
            name, d = next(((n, d) for to, d, n, _ in self.out[a] if to == b), ("?", 0))
            if out and out[-1][0] == name:
                out[-1][1] += d
            else:
                out.append([name, d])
        return out
