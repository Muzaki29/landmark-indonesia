import math
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_city as bc  # noqa: E402


class Geometry(unittest.TestCase):
    def test_tidy_removes_closing_and_collinear_points(self):
        ring = [(0, 0), (5, 0), (10, 0), (10, 6), (0, 6), (0, 0)]
        self.assertEqual(bc.tidy(ring), [(0, 0), (10, 0), (10, 6), (0, 6)])

    def test_oriented_box_follows_a_rotated_house(self):
        c, s = math.cos(0.5), math.sin(0.5)
        house = [(x * c - y * s + 20, x * s + y * c - 7) for x, y in ((-6, -3), (6, -3), (6, 3), (-6, 3))]
        size, cx, cy, ux, uy, a, b = bc.oriented_box(house)
        self.assertAlmostEqual(size, 72, places=5)
        self.assertAlmostEqual(cx, 20, places=5)
        self.assertAlmostEqual(cy, -7, places=5)
        self.assertAlmostEqual(a, 6, places=5)
        self.assertAlmostEqual(b, 3, places=5)
        self.assertAlmostEqual(abs(ux * c + uy * s), 1, places=5)

    def test_stated_levels_win_over_a_guess(self):
        self.assertEqual(bc.guess_height({"building:levels": "10"}, 50, 1), (34.6, True))
        height, known = bc.guess_height({}, 80, 1)
        self.assertFalse(known)
        self.assertTrue(3 < height < 11)

    def test_crossings_ignores_shared_ends(self):
        segs = np.array([(0, -5, 0, 5), (10, 0, 20, 0), (0, 3, 10, 3)], dtype=float)
        self.assertEqual(list(bc.crossings(((-10, 0), (10, 0)), segs)), [0])

    def test_ramps_fall_at_the_given_slope(self):
        z = bc.ramp_heights({"a": 6.0}, {"a": [("b", 50)], "b": [("a", 50), ("c", 200)], "c": [("b", 200)]}, slope=0.05)
        self.assertAlmostEqual(z["b"], 3.5)
        self.assertNotIn("c", z)

    def test_links_split_only_where_roads_meet(self):
        road = lambda nodes: {"nodes": nodes, "pts": [(n, 0, 0) for n in nodes], "cls": 1, "lanes": 2, "oneway": True}
        links = bc.split_links([road([1, 2, 3]), road([3, 4]), road([9, 4])])
        self.assertEqual(sorted(tuple(l["nodes"]) for l in links), [(1, 2, 3, 4), (9, 4)])


if __name__ == "__main__":
    unittest.main()
