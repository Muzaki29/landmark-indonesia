import unittest

from build_map import closed, cut_west, inside, near, runs, simplify

SQUARE = [(0, 0), (10, 0), (10, 10), (0, 10)]


class BuildMapTest(unittest.TestCase):
    def test_simplify_keeps_corners_only(self):
        self.assertEqual(simplify([(0, 0), (5, 0.1), (10, 0), (10, 10)], 0.5), [(0, 0), (10, 0), (10, 10)])

    def test_closed_ring_runs_counter_clockwise(self):
        self.assertEqual(set(closed([(0, 0), (0, 10), (5, 10), (10, 10), (10, 0), (0, 0)], 0.5)), set(SQUARE))
        ring = closed([(0, 0), (0, 10), (10, 10), (10, 0)], 0.5)
        self.assertGreater(sum(a * d - c * b for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1])), 0)

    def test_cut_and_runs_stay_inside(self):
        self.assertTrue(all(x >= 4 for x, _ in cut_west(SQUARE, 4)))
        run, = runs([(-5, 5), (15, 5)], SQUARE)
        self.assertTrue(all(inside(point, SQUARE) for point in run[1:]))

    def test_near_counts_the_edge(self):
        self.assertTrue(near((12, 5), SQUARE, 3))
        self.assertFalse(near((14, 5), SQUARE, 3))


if __name__ == '__main__':
    unittest.main()
