import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check  # noqa: E402


def moving(count, start=60.0):
    """Frames that drift slowly, like an ordinary shot."""
    base = np.tile(np.linspace(0, 80, check.W, dtype="float32"), (check.H, 1))
    return np.stack([base + start + i * 0.3 for i in range(count)])


class Picture(unittest.TestCase):
    def test_a_normal_shot_with_an_expected_cut_passes(self):
        film = np.concatenate([moving(60), moving(60, 120)])
        self.assertEqual(check.picture_faults(film, 30, [2.0], 4.0), [])

    def test_a_single_bad_frame_is_found(self):
        film = moving(90)
        film[40] += 50
        found = [round(s * 30) for s, text in check.picture_faults(film, 30, [], 3.0) if "lompatan" in text]
        self.assertIn(40, found)

    def test_black_and_frozen_pictures_are_found(self):
        film = moving(120)
        film[30:36] = 0
        film[60:90] = film[60]
        text = " ".join(t for _, t in check.picture_faults(film, 30, [], 4.0))
        self.assertIn("layar hitam", text)
        self.assertIn("beku", text)


if __name__ == "__main__":
    unittest.main()
