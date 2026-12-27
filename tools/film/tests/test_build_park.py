import contextlib
import io
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_park as bp  # noqa: E402


class Sunlight(unittest.TestCase):
    """The photograph shows sun on a lawn, so no tree may stand in that light."""

    lawn = [{"box": [0, 0, 20, 20], "sun": [270, 10]}]  # sun in the west, 10 degrees up

    def light(self, *trees):
        flat = [v for t in trees for v in t]
        with contextlib.redirect_stdout(io.StringIO()):
            out = bp.let_sun_in(flat, self.lawn, lambda x, y: 0)
        return [tuple(out[i:i + 4]) for i in range(0, len(out), 4)]

    def test_a_tree_towards_the_sun_stays_below_the_beam(self):
        (x, y, _, tall), = self.light((-60, 10, 1, 25))
        self.assertEqual((x, y), (-60, 10))
        self.assertAlmostEqual(tall, 60 * math.tan(math.radians(10)) + 0.5, delta=0.1)

    def test_trees_beside_or_behind_the_lawn_keep_their_height(self):
        trees = [(-60, 90, 1, 25), (80, 10, 2, 25)]
        self.assertEqual(self.light(*trees), trees)

    def test_a_tree_too_low_to_fit_is_left_out(self):
        self.assertEqual(self.light((-5, 10, 1, 25)), [])


if __name__ == "__main__":
    unittest.main()
