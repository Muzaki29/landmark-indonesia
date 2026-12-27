"""Music and location sound of the Taman Mini film. `sound.py` picks this file up by its name.

The music is original. Angklung and sasando carry it; each of the three
pavilions answers for one bar with sounds modelled on instruments from its own
province: talempong (Sumatera Barat), hasapi and taganing (Sumatera Utara),
gangsa (Bali). One bar is three seconds, so every scene starts on a bar.
"""

from __future__ import annotations

import numpy as np

from sound import SR, Bus, band, bass, fade, gong, kecrek, kendang, keys, midi, murmur, noise, pad, reverb, rng, room, seconds, struck, suling, wander


# ---------------------------------------------------------------- instruments
def angklung(f, length, v=1.0):
    """Two bamboo tubes shaken in a frame: a quick row of knocks that melts into one note."""
    out = np.zeros(int((length + 0.4) * SR))
    rate = rng.uniform(9.6, 11.2)
    for tube, loud, late in ((1, 1.0, 0.0), (2, 0.5, 0.5)):
        at = late / rate
        while at < length:
            hit = struck(f * tube * (1 + rng.normal(0, 0.0012)), [(1, 1, 0.10, 0), (2.74, 0.13, 0.02, 1), (4.6, 0.06, 0.01, 2)], 0.36, 0.10)
            i = int((at + rng.uniform(0, 0.012)) * SR)
            hit = hit[: len(out) - i]
            out[i:i + len(hit)] += hit * loud * rng.uniform(0.75, 1) * min(1, 0.45 + at / 0.18) * (1 - 0.3 * at / length)
            at += 1 / rate
    return v * 0.5 * out


def sasando(f, v=1.0, length=2.4):
    """Strings around a bamboo tube inside a palm-leaf bowl: a harp with a dry, leafy body."""
    k = (220 / f) ** 0.45
    modes = [(n * (1 + 0.00009 * n * n), abs(np.sin(n * np.pi * 0.17)) * n**-0.75, 1.5 * k / (1 + 0.42 * (n - 1)), n * 1.3) for n in range(1, 13)]
    y = struck(f, modes, length, 0.06)
    return v * 0.62 * (y + 0.35 * band(y, 380, 950))


def talempong(f, v=1.0):
    """Small bronze kettles from Minangkabau, brighter and shorter than the pots of Java."""
    return v * struck(f, [(1, 0.9, 0.42, 0), (2.02, 0.34, 0.24, 1), (2.71, 0.4, 0.26, 2), (3.94, 0.2, 0.12, 0), (5.3, 0.1, 0.06, 1)], 1.1, 0.22)


def hasapi(f, v=1.0):
    """The two-stringed lute of the Batak Toba: nasal and quickly gone."""
    modes = [(n, abs(np.sin(n * np.pi * 0.11)) * n**-0.5, 0.26 / (1 + 0.12 * n), n) for n in range(1, 15)]
    return v * 0.55 * struck(f, modes, 0.7, 0.18)


def taganing(f, v=1.0):
    """One of five tuned drums, played with sticks."""
    t = seconds(0.42)
    y = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.22 * np.exp(-t / 0.016))) / SR) * np.exp(-t / 0.10) + 0.3 * np.sin(2 * np.pi * f * 1.58 * t) * np.exp(-t / 0.045)
    c = band(noise(0.02), 1200, 6000) * np.exp(-seconds(0.02) / 0.004)
    y[: len(c)] += c * 0.5
    return v * fade(y, 0.0005, 0.02)


def gangsa(f, v=1.0, length=1.6):
    """Balinese bronze keys come in pairs, tuned a little apart so that together they shimmer."""
    return v * 0.5 * sum(struck(f + d, [(1, 1, 0.75, 0), (2.76, 0.3, 0.22, 1), (5.4, 0.14, 0.07, 2), (8.9, 0.05, 0.03, 0)], length, 0.2) for d in (0, 7.2))


def ceng(v=1.0):
    n = 0.16
    return v * band(noise(n), 4200, 13000) * np.exp(-seconds(n) / 0.035)


def musicbox(f, v=1.0):
    return v * struck(f, [(1, 1, 0.8, 0), (2.0, 0.1, 0.4, 1), (4.1, 0.16, 0.12, 0), (6.27, 0.2, 0.05, 2)], 2.0, 0.05)


def swell(length, low=900, high=9000):
    """A cymbal roll that grows towards its last moment."""
    t = seconds(length)
    return fade(band(noise(length)[: len(t)], low, high) * (t / length) ** 2.6, 0.05, 0.03)


# ---------------------------------------------------------------- the score
CHORD = {  # pad notes, bass note, notes the plucked strings play
    "D": ([50, 57, 62, 66], 38, [62, 66, 69, 74, 78, 81]),
    "G": ([47, 55, 59, 62], 43, [62, 67, 71, 74, 79, 83]),
    "A": ([49, 57, 61, 64], 33, [61, 64, 69, 73, 76, 81]),
    "Bm": ([47, 54, 59, 62], 35, [59, 66, 71, 74, 78, 83]),
    "Em": ([52, 55, 59, 64], 40, [59, 64, 67, 71, 76, 79]),
    "F#m": ([49, 54, 57, 61], 42, [61, 66, 69, 73, 78, 81]),
}
BARS = "D G  D A  Bm G  D G F#m  G A  Em A  D G  Bm G  D/A Bm/G D/A  D D".split()

# Notes as (midi, beats); None rests.
THEME = [(69, 1), (71, 0.5), (74, 0.5), (78, 1.5), (76, 0.5), (74, 1), (76, 0.5), (71, 0.5), (69, 2)]
SHOW = [(69, 0.5), (71, 0.5), (74, 1), (76, 0.5), (78, 0.5), (81, 1), (78, 0.75), (76, 0.25), (74, 1), (76, 0.5), (78, 0.5), (74, 1)]
FLOAT = [(74, 1.5), (71, 0.5), (74, 2), (76, 1.5), (73, 0.5), (69, 2)]
DUSK = [(78, 2), (76, 0.5), (74, 1.5), (71, 1), (74, 1), (69, 2)]
BOX = [(83, 0.5), (79, 0.5), (76, 0.5), (79, 0.5), (83, 0.5), (86, 0.5), (83, 1), (81, 0.5), (76, 0.5), (73, 0.5), (76, 0.5), (81, 1), (85, 0.5), (81, 0.5)]


def compose(film):
    length = film["duration"] + 3
    beat = 60 / film["bpm"]
    bar, step = beat * 4, beat / 4
    bamboo, strings, bronze, low, air, drum, flute = (Bus(length) for _ in range(7))

    def chord(b, at=0.0):
        """The chord that sounds in bar `b`, `at` beats after it began."""
        parts = BARS[b].split("/")
        return CHORD[parts[min(len(parts) - 1, int(at / 4 * len(parts)))]]

    def tune(start_bar, notes, play, gain, shift=0, pan=0.0, bus=None):
        at, last = start_bar * bar, None
        for n, long in notes:
            if n is not None:
                (bus or bamboo).add(play(midi(n + shift), long * beat, last), at + rng.uniform(0, 0.006), gain, pan)
            last = None if n is None else midi(n + shift)
            at += long * beat

    shake = lambda f, long, last: angklung(f, long * 0.96)
    blow = lambda f, long, last: suling(f, long * 0.95, 1.0, last if last and 0.7 < last / f < 1.42 else None)

    def pluck(b, power, order=(0, 2, 3, 4, 2, 3, 5, 3), first=0.0):
        for i, k in enumerate(order):
            at = i * 4 / len(order)
            if at >= first:
                strings.add(sasando(midi(chord(b, at)[2][k]), power * (1 if i % 4 == 0 else 0.72)), b * bar + at * beat + rng.uniform(0, 0.008), 0.15, 0.5 * np.sin(i * 1.7))

    def walk(b, power, rhythm=((0, 1.5), (1.5, 0.5), (2, 1.5), (3.5, 0.5))):
        for i, (at, long) in enumerate(rhythm):
            low.add(bass(midi(chord(b, at)[1] + (7 if i % 4 == 3 else 0)), long * beat * 0.92, power), b * bar + at * beat, 0.24)

    def beats(b, power, fill=False):
        pattern = {0: "dung", 3: "tak", 4: "tung", 7: "tak", 8: "dung", 10: "tung", 12: "tak", 14: "tung"}
        if fill:
            pattern |= {13: "tung", 15: "tung"}
        for i, kind in pattern.items():
            drum.add(kendang(kind, power * (1 if i % 4 == 0 else 0.66)), b * bar + i * step + rng.uniform(-0.004, 0.004), 0.32, 0.06)
        for i in range(0, 16, 2):
            drum.add(kecrek(power * (0.85 if i % 4 == 2 else 0.45)), b * bar + i * step, 0.06, -0.3)

    # Long chords under everything; darker from above, open for the show.
    warm = {0: 480, 1: 640, 9: 1300, 10: 1300, 15: 700, 16: 620, 17: 1700, 18: 1700, 19: 1300}
    for b, name in enumerate(BARS):
        parts = name.split("/")
        for i, part in enumerate(parts):
            air.add(pad(CHORD[part][0], bar / len(parts), warm.get(b, 1000)), (b + i / len(parts)) * bar, 0.16 if b < 17 else 0.2)

    # The map from the sky: a gong, then strings that run faster as the ground comes near.
    # It swells in, because AAC overshoots when a video opens with a hard blow.
    low.add(fade(gong(36.7), 0.22), 0.04, 0.34)
    for at, n in ((2.55, 74), (3.05, 78), (3.5, 69), (3.9, 74), (4.25, 78), (4.55, 81), (4.8, 74), (5.02, 78), (5.2, 81), (5.36, 86), (5.5, 81), (5.63, 86), (5.75, 90), (5.87, 93)):
        strings.add(sasando(midi(n), 0.45 + 0.09 * max(0, at - 3)), at, 0.13, rng.uniform(-0.6, 0.6))

    # Along the shore: strings alone; the bamboo answers at the end of the line.
    pluck(2, 0.75), pluck(3, 0.8)
    walk(2, 0.5, ((0, 3.6),)), walk(3, 0.55, ((0, 2.4), (2.5, 1.3)))
    tune(3, [(None, 2.5), (64, 0.5), (66, 0.5), (69, 0.5)], shake, 0.10, 0, 0.15)

    # The tower: the theme.
    tune(4, THEME, shake, 0.17, 0, -0.1)
    for b in (4, 5):
        pluck(b, 0.7), walk(b, 0.7), beats(b, 0.34 + 0.08 * (b - 4), b == 5)

    # Three pavilions, one bar each.
    minang = [74, 76, 78, 81, 76, 78, 74, 76, 78, 81, 83, 81, 78, 76, 74, 71]
    for i, n in enumerate(minang):
        bronze.add(talempong(midi(n), 0.95 if i % 4 == 0 else 0.62), 6 * bar + i * step, 0.13, -0.35 if i % 2 else 0.35)
        if i % 4 == 2:
            bronze.add(talempong(midi(n - 12), 0.6), 6 * bar + i * step, 0.1, 0)
    beats(6, 0.62), walk(6, 0.75)

    batak = [67, 67, 71, 69, 67, 69, 71, 74, 71, 71, 69, 67, 69, 67, 64, 67]
    toms = {0: 98, 2: 147, 3: 131, 4: 110, 6: 165, 7: 147, 8: 98, 10: 147, 11: 165, 12: 131, 13: 147, 14: 165, 15: 196}
    for i, n in enumerate(batak):
        strings.add(hasapi(midi(n), 0.95 if i % 4 == 0 else 0.68), 7 * bar + i * step, 0.17, 0.25)
        if i in toms:
            drum.add(taganing(toms[i], 0.85 if i % 4 == 0 else 0.6), 7 * bar + i * step, 0.26, -0.2 + 0.4 * (toms[i] > 140))
    for at, f in ((0, 98), (2, 131)):
        low.add(gong(f, 0.5), 7 * bar + at * beat, 0.13)
    walk(7, 0.7)

    # Bali: two players share one fast line, every other note each.
    bali = [81, 78, 79, 81, 85, 81, 79, 78, 79, 81, 85, 86, 85, 81, 79, 78]
    low.add(gong(46.2), 8 * bar, 0.27)
    for i, n in enumerate(bali):
        bronze.add(gangsa(midi(n), 0.9 if i % 4 == 0 else 0.62), 8 * bar + i * step, 0.11, -0.5 if i % 2 else 0.5)
        if i % 4 == 0:
            bronze.add(gangsa(midi(n - 24), 0.8, 2.4), 8 * bar + i * step, 0.12, 0)
        if i % 2 or i in (0, 8, 12):
            drum.add(ceng(0.7 if i % 4 == 3 else 0.45), 8 * bar + i * step, 0.06, 0.3)
    beats(8, 0.66, True), walk(8, 0.7)

    # In the cabin the ground lets go: strings, long notes, a flute.
    for b in (9, 10):
        pluck(b, 0.8, (0, 2, 3, 4, 5, 4, 3, 2)), walk(b, 0.5, ((0, 3.6),))
    tune(9, FLOAT, blow, 0.12, 0, 0.12, flute)

    # The children's castle: a music box, and bamboo that answers it.
    tune(11, BOX, lambda f, long, last: musicbox(f), 0.12, 0, 0.2, bronze)
    for b in (11, 12):
        for i in range(8):
            strings.add(sasando(midi(chord(b, i / 2)[2][(0, 2, 3, 2, 1, 2, 3, 2)[i]]), 0.62, 0.5), (b + i / 8) * bar, 0.14, -0.3)
        walk(b, 0.6, ((0, 0.9), (1, 0.5), (2, 0.9), (3, 0.5)))
        for i in range(0, 16, 4):
            drum.add(kecrek(0.7), b * bar + (i + 2) * step, 0.07, 0.3)
    tune(12, [(None, 2), (69, 0.5), (71, 0.5), (73, 0.5), (76, 0.5)], shake, 0.12)

    # The golden snail: the theme again, now with a second voice below it.
    low.add(gong(49.0), 13 * bar, 0.22)
    tune(13, THEME, shake, 0.17, 0, -0.15)
    tune(13, [(66, 2), (69, 2), (67, 2), (62, 2)], shake, 0.12, 0, 0.3)
    for b in (13, 14):
        pluck(b, 0.8), walk(b, 0.8), beats(b, 0.55, b == 14)

    # Dusk: the band rests, the flute stays; then a roll grows into the night.
    low.add(gong(41.2), 15 * bar, 0.3)
    tune(15, DUSK, blow, 0.115, 0, -0.1, flute)
    for b in (15, 16):
        for i, k in enumerate((0, 2, 3, 2)):
            air.add(np.repeat(keys(midi(chord(b)[2][k] - 12), beat, 0.7)[:, None], 2, 1), b * bar + i * beat, 0.14)
        walk(b, 0.5, ((0, 3.6),))
    air.add(swell(2.1), 17 * bar - 2.1, 0.10)
    for i in range(12):
        drum.add(kendang("tung" if i % 3 else "dung", 0.2 + i * 0.045), 16 * bar + 2.5 * beat + i * step / 2, 0.24)

    # The fountains: everybody plays.
    low.add(gong(55.0), 17 * bar, 0.26)
    tune(17, SHOW, shake, 0.17, 0, -0.12)
    tune(17, SHOW, shake, 0.09, 12, 0.25)
    for b in (17, 18):
        beats(b, 0.95, True), walk(b, 0.95), pluck(b, 0.85)
        for i in range(16):
            bronze.add(gangsa(midi(chord(b, i / 4)[2][(3, 4, 5, 4)[i % 4]] + 12), 0.5 if i % 4 else 0.75, 0.9), b * bar + i * step, 0.05, 0.6 if i % 2 else -0.6)
        for i in (4, 12):
            drum.add(ceng(1.0), b * bar + i * step, 0.09, 0)

    # Rising: the drums stay below, one long shake of bamboo carries the camera up.
    for i, n in enumerate((62, 66, 69, 74)):
        bamboo.add(angklung(midi(n), bar * 0.94), 19 * bar + i * 0.05, 0.095, -0.45 + i * 0.3)
    pluck(19, 0.85, (0, 2, 3, 4, 5, 4, 5, 4)), walk(19, 0.7, ((0, 1.9), (2, 1.9)))

    # Closing chord
    low.add(gong(36.7), 20 * bar, 0.32), low.add(gong(73.4, 0.6), 20 * bar, 0.15)
    for i, n in enumerate((62, 66, 69, 74, 78, 81, 86)):
        strings.add(sasando(midi(n), 0.85, 3.4), 20 * bar + i * 0.085, 0.15, -0.5 + i * 0.16)
    tune(20, [(None, 1), (69, 0.5), (71, 0.5), (74, 2)], shake, 0.12)
    walk(20, 0.6, ((0, 3.8),))
    bronze.add(musicbox(midi(86), 0.9), 21 * bar + 0.5 * beat, 0.08, 0.2)

    hall, small = room(2.8, 5600, 3), room(0.9, 7000, 4)
    mix = bamboo.x + reverb(bamboo.x, hall) * 0.42 + strings.x + reverb(strings.x, hall) * 0.4 + bronze.x + reverb(bronze.x, hall) * 0.42
    mix += flute.x * 0.8 + reverb(flute.x, hall) * 0.6 + air.x + reverb(air.x, hall) * 0.3 + low.x + drum.x + reverb(drum.x, small) * 0.18
    return mix.astype("float32")


# ---------------------------------------------------------------- sounds of the park
def spread(x, seed_shift=0.0):
    return np.stack([x, np.roll(x, int((0.011 + seed_shift) * SR))], axis=1)


def lapping(length):
    """Small waves against a stone wall: soft slaps, and air that bubbles out of the joints."""
    out = np.zeros((int(length * SR), 2))
    at = 0.0
    while at < length - 1:
        n = rng.uniform(0.35, 0.8)
        t = seconds(n)
        slap = band(noise(n)[: len(t)], 220, rng.uniform(1100, 2600)) * np.sin(np.pi * np.minimum(1, t / n)) ** 1.6 * rng.uniform(0.25, 0.7)
        for _ in range(rng.integers(1, 5)):
            d = rng.uniform(0.02, 0.055)
            u = seconds(d)
            f = rng.uniform(380, 980)
            blip = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.9 * u / d)) / SR) * np.sin(np.pi * u / d) * rng.uniform(0.05, 0.22)
            j = rng.integers(0, max(1, len(slap) - len(blip)))
            slap[j:j + len(blip)] += blip
        i, p = int(at * SR), rng.uniform(0.1, 0.9)
        slap = slap[: len(out) - i]
        out[i:i + len(slap), 0] += slap * np.sqrt(1 - p)
        out[i:i + len(slap), 1] += slap * np.sqrt(p)
        at += rng.uniform(0.22, 0.62)
    return out


def fountain(length, power=1.0):
    """Water thrown up and falling back: a wide hiss, a low rumble, and heavy drops on the surface."""
    n = int(length * SR)
    hiss = np.stack([band(noise(length + 0.01)[:n], 700, 9500) for _ in range(2)], axis=1) * 0.55
    low = np.stack([band(noise(length + 0.01)[:n], 90, 420) for _ in range(2)], axis=1) * 0.8
    out = (hiss * wander(length, 1.4, 0.72, 1.1)[:n, None] + low * wander(length, 1.1, 0.6, 1.1)[:n, None]) * 0.16
    for _ in range(int(length * 150)):
        d = rng.uniform(0.003, 0.012)
        u = seconds(d * 5)
        s = np.sin(2 * np.pi * rng.uniform(600, 3400) * u) * np.exp(-u / d) * rng.uniform(0.01, 0.07)
        i, p = rng.integers(0, n - len(s)), rng.random()
        out[i:i + len(s), 0] += s * (1 - p)
        out[i:i + len(s), 1] += s * p
    return out * power


def bird(kind):
    if kind == "kutilang":  # a bulbul: a few round whistles going down
        parts = []
        for f in rng.uniform(2300, 3300) * np.array([1, 1.12, 0.94, 0.86])[: rng.integers(3, 5)]:
            t = seconds(rng.uniform(0.07, 0.13))
            parts += [fade(np.sin(2 * np.pi * np.cumsum(f * (1 + 0.07 * np.sin(np.pi * t / t[-1]))) / SR), 0.015, 0.03), np.zeros(int(0.045 * SR))]
        return np.concatenate(parts)
    if kind == "tekukur":  # a spotted dove: low, soft, three beats
        parts = []
        for f, d in ((540, 0.16), (500, 0.13), (560, 0.42)):
            t = seconds(d)
            parts += [fade(np.sin(2 * np.pi * np.cumsum(f * (1 + 0.03 * np.sin(np.pi * t / d))) / SR) * (1 + 0.25 * np.sin(2 * np.pi * 27 * t) * (d < 0.15)), 0.03, 0.06), np.zeros(int(0.07 * SR))]
        return np.concatenate(parts) * 0.8
    t = seconds(0.055)  # a sparrow
    f = rng.uniform(3900, 5200)
    chip = fade(np.sin(2 * np.pi * np.cumsum(f * (1.12 - 0.3 * t / 0.055)) / SR), 0.006, 0.02)
    return np.concatenate([np.concatenate([chip * rng.uniform(0.6, 1), np.zeros(int(rng.uniform(0.05, 0.12) * SR))]) for _ in range(rng.integers(2, 5))])


def cicadas(length):
    """The tree cicadas that start when the sun gets low."""
    t = seconds(length)
    out = np.zeros((len(t), 2))
    for _ in range(4):
        f, rate, p = rng.uniform(4300, 6200), rng.uniform(95, 150), rng.random()
        y = band(noise(length)[: len(t)], f * 0.93, f * 1.07) * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * rate * t))) * wander(length, 0.6, 0.1, 1)[: len(t)]
        out[:, 0] += y * (1 - p)
        out[:, 1] += y * p
    return out


def crickets(length, count=7):
    out = np.zeros((int(length * SR), 2))
    t = seconds(0.016)
    for _ in range(count):
        f, gap, p, loud = rng.uniform(3700, 4900), rng.uniform(0.34, 0.62), rng.random(), rng.uniform(0.3, 1)
        pulse = np.sin(2 * np.pi * f * t) * np.sin(np.pi * t / 0.016)
        chirp = np.concatenate([np.concatenate([pulse, np.zeros(int(0.012 * SR))]) for _ in range(rng.integers(3, 5))]) * loud
        at = rng.uniform(0, gap)
        while at < length - 0.3:
            i = int(at * SR)
            out[i:i + len(chirp), 0] += chirp * (1 - p)
            out[i:i + len(chirp), 1] += chirp * p
            at += gap * rng.uniform(0.96, 1.05)
    return out


def cabin(length):
    """Inside a hanging cabin: the hum of the rope through the roof, air along the panels, a creak now and then."""
    t = seconds(length)
    hum = sum(a * np.sin(2 * np.pi * f * t + f) for f, a in ((46, 0.5), (92.4, 0.32), (139, 0.16), (185, 0.07))) * wander(length, 2.2, 0.75, 1)[: len(t)]
    out = spread(hum * 0.5, 0.002) + np.stack([band(noise(length)[: len(t)], 130, 620) for _ in range(2)], axis=1) * wander(length, 0.8, 0.35, 1)[: len(t), None] * 0.5
    for at in np.arange(0.9, length - 0.8, 1.7):
        d = rng.uniform(0.25, 0.45)
        u = seconds(d)
        f = rng.uniform(420, 700) * (1 + 0.16 * np.sin(np.pi * u / d))
        creak = band(np.sign(np.sin(2 * np.pi * np.cumsum(f / 9) / SR)) * np.sin(np.pi * u / d) ** 2, 500, 2600) * 0.09
        i = int((at + rng.uniform(-0.2, 0.2)) * SR)
        out[i:i + len(creak)] += creak[:, None]
    return out


def street(film):
    """Everything heard on location, scene by scene."""
    length = film["duration"] + 3
    out, wet = Bus(length), Bus(length)

    def wind(a, b, gain, low=140, high=700, soft=0.5, shape=None):
        n = b - a
        x = np.stack([band(noise(n), low, high) for _ in range(2)], axis=1) * wander(n, 0.9, 0.35, 1)[:, None]
        if shape:
            x *= np.interp(seconds(n), *shape)[:, None]
        out.add(fade(x, soft, soft), a, gain)

    def birds(a, b, count, gain, kinds=("kutilang", "pipit", "tekukur")):
        for at in np.sort(rng.uniform(a, b - 0.6, count)):
            wet.add(bird(kinds[rng.integers(0, len(kinds))]), at, gain * rng.uniform(0.4, 1), rng.uniform(-0.8, 0.8))

    def people(a, b, voices, gain, children=0, soft=0.4):
        out.add(fade(murmur(b - a, voices), soft, soft), a, gain)
        if children:
            out.add(fade(murmur(b - a, children, 250, 430, 1.22), soft, soft), a, gain * 0.8)

    # From high above to the lake: thin wind, a rush during the fall, then the park itself.
    wind(0, 6.1, 0.17, 160, 760, 0.12, ([0, 1, 3.1, 4.6, 6], [0.55, 0.6, 1.5, 0.9, 0.2]))
    wind(1.4, 5.9, 0.10, 700, 3800, 0.6, ([0, 1.8, 3.2, 4.5], [0, 1, 0.55, 0]))
    birds(4.3, 6.2, 3, 0.04)
    people(4.2, 6.2, 12, 0.18, 6, 0.8)

    # Close to the water.
    out.add(fade(lapping(6.2), 0.15, 0.2), 5.9, 0.7)
    wind(6, 12, 0.07)
    birds(6.3, 12, 6, 0.045)
    people(6, 12, 10, 0.14, 6)

    # On the tower late in the afternoon.
    wind(12, 18, 0.2, 170, 900)
    birds(12.2, 18, 5, 0.03, ("pipit", "tekukur"))
    out.add(fade(cicadas(6), 0.4, 0.3), 12, 0.06)
    people(12, 18, 12, 0.13, 5)

    # Three pavilions: courtyards with visitors.
    for a, voices, children in ((18, 20, 6), (21, 26, 8), (24, 16, 5)):
        people(a, a + 3.05, voices, 0.55, children, 0.06)
        birds(a + 0.2, a + 3, 3, 0.04)
        for i in range(8):
            wet.add(band(noise(0.05), 180, 1100) * np.exp(-seconds(0.05) / 0.012), a + 0.12 + i * 0.36 + rng.uniform(-0.05, 0.05), 0.06, rng.uniform(-0.5, 0.5))

    # In the cabin, with the park far below.
    out.add(fade(cabin(6.1), 0.05, 0.15), 26.98, 0.24)
    people(27, 33, 8, 0.05, 6)

    # The castle: mostly children.
    people(33, 39, 10, 0.34, 20, 0.12)
    birds(33.2, 39, 6, 0.04, ("pipit", "kutilang"))
    wind(35, 39.2, 0.05)

    # The snail in the low sun.
    people(39, 45, 18, 0.36, 6, 0.15)
    out.add(fade(cicadas(6), 0.3, 0.3), 39, 0.08)
    birds(39.2, 45, 5, 0.035)

    # Dusk at the monument: jets in the pool, the first crickets.
    out.add(fade(fountain(6.1, 0.8), 0.1, 0.2), 45, 0.55)
    out.add(fade(crickets(6, 6), 0.3, 0.2), 45, 0.045)
    out.add(fade(cicadas(5), 0.3, 1.5), 45, 0.045)
    people(45, 51, 12, 0.16, 3)

    # The show on the lake: one burst of water per beat, and a crowd that likes it.
    out.add(fade(fountain(6.6, 1.2), 0.05, 0.6), 50.95, 0.7)
    beat = 60 / film["bpm"]
    for i in range(8):
        t = seconds(0.8)
        burst = band(noise(0.8)[: len(t)], 500, 8000) * np.minimum(1, t / 0.05) * np.exp(-t / 0.22)
        out.add(burst, 51 + i * beat, 0.09, 0.5 * np.sin(i * 2.4))
    people(51, 57, 30, 0.42, 14, 0.1)

    # Straight up: the water stays behind, the wind comes back.
    out.add(fade(fountain(4.4, 1.0), 0.05, 3.9), 57, 0.5)
    people(57, 60, 20, 0.24, 8, 0.1)
    out.add(fade(crickets(7.4, 5), 1.0, 1.5), 57, 0.028)
    wind(57.4, 64.5, 0.16, 140, 560, 2.4)
    return (out.x + wet.x * 0.8 + reverb(wet.x, room(1.6, 5200, 8)) * 0.6).astype("float32")
