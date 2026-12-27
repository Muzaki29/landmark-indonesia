import json
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sound  # noqa: E402
import sound_tmii  # noqa: E402


class Words(unittest.TestCase):
    def test_heard_times_are_kept_and_punctuation_stays(self):
        words = sound.match_words("Perhatian. Terminal pindah.", [("perhatian", 0, 0.8), ("terminal", 1.1, 1.6), ("pindah", 1.7, 2.1)], 2.1)
        self.assertEqual(words[0], ("Perhatian.", 0.0, 0.8))
        self.assertEqual(words[2], ("pindah.", 1.7, 2.1))

    def test_a_misheard_word_is_placed_between_its_neighbours(self):
        words = sound.match_words("berdiri PGC sekarang", [("berdiri", 0, 0.5), ("pecece", 0.6, 1.2), ("sekarang", 1.3, 1.9)], 1.9)
        self.assertEqual(words[1][0], "PGC")
        self.assertAlmostEqual(words[1][1], 0.5)
        self.assertAlmostEqual(words[1][2], 1.3)

    def test_nothing_heard_still_gives_rising_times(self):
        words = sound.match_words("satu dua tiga", [], 3.0)
        starts = [a for _, a, _ in words]
        self.assertEqual(starts, sorted(starts))
        self.assertAlmostEqual(words[-1][2], 3.0)


class Heard(unittest.TestCase):
    def test_digits_count_as_the_words_that_were_spoken(self):
        self.assertEqual([sound.spelled(n) for n in (0, 11, 15, 42, 75, 100, 500, 1984, 2000)], ["nol", "sebelas", "lima belas", "empat puluh dua", "tujuh puluh lima", "seratus", "lima ratus", "seribu sembilan ratus delapan puluh empat", "dua ribu"])
        self.assertEqual(sound.alike("umurnya empat puluh dua tahun", "Umurnya 42 tahun."), 1)
        self.assertLess(sound.alike("Rumahnya, tidak.", "Rumahnya"), 0.8)


class Mix(unittest.TestCase):
    def test_limiter_holds_the_peak(self):
        x = np.zeros((sound.SR, 2))
        x[20000:20400] = 3.0
        x[30000:] = 0.2
        y = sound.limit(x, 0.8)
        self.assertLessEqual(np.abs(y).max(), 0.86)
        self.assertAlmostEqual(float(y[40000, 0]), 0.2, places=3)

    def test_every_scene_starts_on_a_chord(self):
        self.assertEqual(len(sound.BARS), 26)
        self.assertTrue(set(sound.BARS) <= set(sound.CHORD))

    def test_the_park_film_keeps_its_scenes_on_the_bars(self):
        film = json.loads((sound.ROOT / "film" / "tmii" / "film.json").read_text(encoding="utf8"))
        bar = 240 / film["bpm"]
        for at in [s["start"] for s in film["scenes"]] + film["cuts"]:
            self.assertAlmostEqual(at / bar % 1, 0)
        self.assertGreaterEqual(len(sound_tmii.BARS) * bar, film["duration"])
        self.assertTrue({c for b in sound_tmii.BARS for c in b.split("/")} <= set(sound_tmii.CHORD))
        for tune in (sound_tmii.THEME, sound_tmii.SHOW, sound_tmii.FLOAT, sound_tmii.DUSK, sound_tmii.BOX):
            self.assertAlmostEqual(sum(beats for _, beats in tune), 8)


if __name__ == "__main__":
    unittest.main()
