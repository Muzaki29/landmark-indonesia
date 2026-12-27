"""Voice, music and street sound for a film, all from code.

    python -X utf8 tools/film/sound.py pgc          everything
    python -X utf8 tools/film/sound.py pgc --mix    keep the recorded voice, rebuild the rest

Reads   film/<id>/film.json  (scene times, spoken lines)
Writes  artifacts/film/<id>/voice.json  (word times for the subtitles)
        artifacts/film/<id>/sound.wav   (final mix, 48 kHz stereo)

The music is original. `compose` and `street` below belong to the PGC film, with
sounds modelled on gambang kromong; a film with its own score has them in
sound_<id>.py. To use your own voice, replace line-1.wav, line-2.wav, ... in
artifacts/film/<id>/voice/, delete the line-*.json next to them, and run with --mix.
"""

from __future__ import annotations

import difflib
import importlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

ROOT = Path(__file__).resolve().parents[2]
SR = 48000
rng = np.random.default_rng(2)


# ---------------------------------------------------------------- signal tools
def seconds(n):
    return np.arange(int(n * SR)) / SR


def band(x, low=None, high=None, order=2):
    if low and high:
        sos = butter(order, [low, high], "bandpass", fs=SR, output="sos")
    elif low:
        sos = butter(order, low, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, high, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x, axis=0)


def noise(n):
    return rng.standard_normal(int(n * SR)).astype("float32")


def fade(x, a=0.01, b=0.01):
    x = x.copy()
    i, o = min(len(x), int(a * SR)), min(len(x), int(b * SR))
    shape = (-1,) + (1,) * (x.ndim - 1)
    if i:
        x[:i] *= np.linspace(0, 1, i).reshape(shape)
    if o:
        x[-o:] *= np.linspace(1, 0, o).reshape(shape)
    return x


def wander(n, rate, low=0.0, high=1.0):
    """Slow random movement between two values."""
    k = max(4, int(n * rate) + 3)
    y = np.interp(np.linspace(0, k - 1, int(n * SR)), np.arange(k), rng.random(k))
    return low + (high - low) * y


class Bus:
    def __init__(self, length):
        self.x = np.zeros((int(length * SR), 2), dtype="float32")

    def add(self, sound, at, gain=1.0, pan=0.0):
        """`pan` is -1 left to 1 right, or an array that moves along the sound."""
        i = int(at * SR)
        if sound.ndim == 1:
            a = (np.asarray(pan) + 1) * np.pi / 4
            sound = np.stack([sound * np.cos(a) * 1.414, sound * np.sin(a) * 1.414], axis=1)
        if i < 0:
            sound, i = sound[-i:], 0
        n = min(len(sound), len(self.x) - i)
        if n > 0:
            self.x[i:i + n] += sound[:n] * gain


def room(length, bright=6000, seed=1):
    """Impulse response of a space: decaying noise, different in each ear."""
    r = np.random.default_rng(seed)
    t = seconds(length)
    ir = r.standard_normal((len(t), 2)) * np.exp(-6.9 * t / length)[:, None]
    ir[: int(0.012 * SR)] *= 0.2
    ir = band(ir, 180, bright)
    return ir / np.sqrt((ir**2).sum(axis=0, keepdims=True))


def reverb(x, ir):
    return np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in (0, 1)], axis=1).astype("float32")


def level(x):
    return float(20 * np.log10(np.sqrt(np.mean(x**2)) + 1e-9))


# ---------------------------------------------------------------- instruments
def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def struck(f, modes, length, click=0.0):
    t = seconds(length)
    y = sum(a * np.sin(2 * np.pi * f * r * t + p) * np.exp(-t / d) for r, a, d, p in modes if f * r < SR * 0.45)
    if click:
        c = band(noise(0.012), 900, 7000) * np.exp(-seconds(0.012) / 0.003)
        y[: len(c)] += c * click
    return fade(y, 0.0008, 0.02)


def gambang(f, v=1.0):
    """Wooden bars: a short knock with a high overtone that dies first."""
    k = (330 / f) ** 0.4
    return v * struck(f, [(1, 1, 0.17 * k, 0), (3.93, 0.32 * v, 0.05 * k, 1), (9.2, 0.12 * v, 0.016, 2)], 0.7, 0.5 * v)


def kromong(f, v=1.0):
    """Small bronze pots: a clear note with slow beating between close partials."""
    return v * struck(f, [(1, 0.8, 1.0, 0), (1.006, 0.5, 0.8, 1), (2.01, 0.35, 0.5, 0.4), (2.92, 0.22, 0.3, 2), (4.24, 0.16, 0.16, 0), (5.43, 0.08, 0.08, 1)], 2.2, 0.16)


def gong(f=61.7, v=1.0):
    y = struck(f, [(1, 1, 3.2, 0), (1.012, 0.7, 2.7, 1), (1.52, 0.35, 1.9, 2), (2.02, 0.4, 1.6, 0), (2.76, 0.16, 0.9, 1), (3.4, 0.08, 0.5, 0)], 6.5)
    return v * y * np.minimum(1, seconds(6.5) / 0.03)


def kendang(kind, v=1.0):
    if kind == "dung":
        t = seconds(0.45)
        y = np.sin(2 * np.pi * np.cumsum(72 + 46 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.13)
    elif kind == "tung":
        t = seconds(0.3)
        y = np.sin(2 * np.pi * np.cumsum(168 + 60 * np.exp(-t / 0.02)) / SR) * np.exp(-t / 0.075)
    else:
        t = seconds(0.12)
        y = 0.7 * band(noise(0.12), 700, 3800) * np.exp(-t / 0.016) + 0.35 * np.sin(2 * np.pi * 340 * t) * np.exp(-t / 0.03)
    return v * fade(y, 0.0005, 0.01)


def kecrek(v=1.0):
    return v * band(noise(0.09), 6500) * np.exp(-seconds(0.09) / 0.02)


def suling(f, length, v=1.0, start=None):
    """Bamboo flute: breath first, then the tone, with vibrato that arrives late."""
    t = seconds(length + 0.12)
    glide = f * (1 + ((start or f) / f - 1) * np.exp(-t / 0.035))
    vib = 1 + 0.0065 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - 0.22) / 0.3, 0, 1)
    ph = 2 * np.pi * np.cumsum(glide * vib) / SR
    env = np.minimum(1, t / 0.055) * np.minimum(1, np.maximum(0, (length + 0.12 - t) / 0.13)) * (0.86 + 0.14 * np.sin(2 * np.pi * 5.1 * t + 1) * np.clip((t - 0.22) / 0.3, 0, 1))
    breath = band(noise(len(t) / SR + 0.001)[: len(t)], f * 1.4, min(f * 5, 15000)) * 0.05
    return v * env * (np.sin(ph) + 0.16 * np.sin(2 * ph) + 0.07 * np.sin(3 * ph) + breath)


def keys(f, length, v=1.0):
    """Soft felted piano."""
    t = seconds(length + 0.6)
    y = np.sin(2 * np.pi * f * t + 0.55 * np.exp(-t * 5) * np.sin(2 * np.pi * f * t)) + 0.25 * np.exp(-t * 3) * np.sin(4 * np.pi * f * t)
    return v * fade(y * np.exp(-t / 1.25) * np.minimum(1, t / 0.006), 0, 0.25)


def pad(notes, length, bright=1100, v=1.0):
    t = seconds(length + 0.9)
    out = np.zeros((len(t), 2))
    for n in notes:
        for k, det in enumerate((-0.09, -0.04, 0.03, 0.08)):
            f, p = midi(n + det), rng.random()
            saw = 2 * ((f * t + p) % 1) - 1
            out[:, k % 2] += saw
            out[:, (k + 1) % 2] += saw * 0.35
    out = band(out, 90, bright)
    env = np.minimum(1, t / 0.55) * np.minimum(1, np.maximum(0, (length + 0.9 - t) / 0.9))
    return (v * out * env[:, None] / (len(notes) * 2)).astype("float32")


def bass(f, length, v=1.0):
    t = seconds(length + 0.08)
    y = np.tanh(1.4 * (np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t)))
    return v * y * np.minimum(1, t / 0.012) * np.exp(-t / 1.1) * np.minimum(1, np.maximum(0, (length + 0.08 - t) / 0.08))


def chime(notes, gap=0.42):
    """The bell before an announcement."""
    out = np.zeros(int((gap * len(notes) + 2.4) * SR))
    for i, n in enumerate(notes):
        s = struck(midi(n), [(1, 1, 0.9, 0), (2, 0.2, 0.5, 0), (3.99, 0.12, 0.18, 0)], 2.2)
        a = int(i * gap * SR)
        out[a:a + len(s)] += s
    return out


# ---------------------------------------------------------------- street sounds
def passing(length, pitch, kind="moto", wet=0.0):
    """A vehicle going by: engine, tyres, and the drop in pitch as it passes."""
    t = seconds(length)
    c = length * 0.5
    x = (t - c) / (0.34 if kind == "moto" else 0.5)
    near = 1 / (1 + x**2)
    ph = 2 * np.pi * np.cumsum(pitch * (1 - 0.055 * np.tanh(x)) * (1 + 0.006 * np.sin(2 * np.pi * 9 * t))) / SR
    y = sum(np.sin(k * ph + k) * k**-0.85 * (1.3 if k % 2 else 0.8) for k in range(1, 15))
    y = band(y, 60, 1500 if kind == "moto" else 520) * (0.10 if kind == "moto" else 0.13)
    tyre = band(noise(length)[: len(t)], 500, 3800) * 0.05 + band(noise(length)[: len(t)], 2200, 9000) * 0.13 * wet
    pan = np.tanh(x * 0.9) * 0.85 * rng.choice([-1, 1])
    return fade((y * near**1.1 + tyre * near**1.6), 0.15, 0.15), pan


def horn(f=430, taps=2, length=0.09):
    t = seconds(length)
    tone = np.tanh(2.2 * (np.sin(2 * np.pi * f * t) + 0.8 * np.sin(2 * np.pi * f * 1.26 * t)))
    tone = fade(band(tone, 300, 3600), 0.006, 0.02)
    gap = np.zeros(int(0.075 * SR))
    return np.concatenate([np.concatenate([tone, gap]) for _ in range(taps)])


def airbrake():
    t = seconds(0.9)
    return fade(band(noise(0.9), 1400, 9500) * (np.exp(-t / 0.09) + 0.35 * np.exp(-t / 0.33)), 0.002, 0.05)


def murmur(length, voices=26, low=95, high=235, size=1.0):
    """Many people talking at once: vowels without words. Children speak higher and have smaller heads (`size` above 1)."""
    out = np.zeros((int(length * SR), 2))
    for _ in range(voices):
        base = rng.uniform(low, high)
        t = seconds(length)
        ph = 2 * np.pi * np.cumsum(base * (1 + 0.16 * (wander(length, 2.4) - 0.5))) / SR
        src = sum(np.sin(k * ph) / k for k in range(1, 12)) + 0.25 * noise(length)
        syll = np.clip(wander(length, rng.uniform(4.5, 6.5), -0.6, 1), 0, 1) * np.clip(wander(length, 0.5, -0.7, 1.4), 0, 1)
        f1, f2 = rng.uniform(380, 720) * size, rng.uniform(1000, 2100) * size
        y = (band(src, f1 * 0.8, f1 * 1.25) + 0.55 * band(src, f2 * 0.86, f2 * 1.16)) * syll
        a = rng.uniform(0.15, 1.4)
        out[:, 0] += y * np.cos(a) * rng.uniform(0.3, 1)
        out[:, 1] += y * np.sin(a) * rng.uniform(0.3, 1)
    return fade(out / voices * 2.2, 0.4, 0.4)


def rainfall(length, open_air):
    hiss = np.stack([band(noise(length), 900 if open_air else 350, 11000 if open_air else 4200) for _ in range(2)], axis=1)
    hiss *= wander(length, 1.2, 0.8, 1.1)[:, None] * (0.10 if open_air else 0.075)
    drops = np.zeros((int(length * SR), 2))
    for _ in range(int(length * (120 if open_air else 190))):
        f, d = rng.uniform(900, 4200) if open_air else rng.uniform(420, 1900), rng.uniform(0.004, 0.014)
        t = seconds(d * 5)
        s = np.sin(2 * np.pi * f * (1 + 0.4 * t / d * 0.1) * t) * np.exp(-t / d) * rng.uniform(0.02, 0.13)
        i = rng.integers(0, len(drops) - len(s))
        p = rng.random()
        drops[i:i + len(s), 0] += s * (1 - p)
        drops[i:i + len(s), 1] += s * p
    return hiss + drops


def thunder(close):
    length = 6.0
    t = seconds(length)
    out = np.zeros((len(t), 2))
    for c in (0, 1):
        roll = band(noise(length), 28, 170 if close else 110) * np.exp(-t / (1.7 if close else 1.9)) * wander(length, 7, 0.25, 1.4)
        out[:, c] = roll * np.minimum(1, t / (0.004 if close else 0.25)) * 3.4
        if close:
            out[:, c] += band(noise(length), 260, 5200) * (np.exp(-t / 0.05) + 0.4 * np.exp(-np.maximum(t - 0.11, 0) / 0.09) * (t > 0.11)) * 0.9
    return np.tanh(out)


def clank(f):
    return struck(f, [(1, 1, 0.09, 0), (1.71, 0.7, 0.07, 1), (2.63, 0.5, 0.05, 2), (3.94, 0.4, 0.03, 0), (5.3, 0.3, 0.02, 1)], 0.5, 0.8)


# ---------------------------------------------------------------- the score
CHORD = {  # pad notes, bass note, notes the wooden bars play
    "G": ([55, 59, 62, 69], 43, [67, 71, 74, 76, 79]),
    "Em": ([52, 59, 62, 67], 40, [64, 67, 71, 74, 76]),
    "C": ([48, 55, 62, 64], 36, [64, 67, 69, 74, 76]),
    "D": ([50, 57, 62, 67], 38, [62, 69, 74, 76, 81]),
    "Am": ([45, 52, 57, 67], 33, [64, 67, 69, 74, 76]),
}
BARS = "Em C D  G C D  Em D G D  G Em C D  Em C Am D  G C D  G C D  G G".split()
WEAVE = [0, 2, 1, 3, 2, 4, 3, 2, 1, 3, 2, 4, 3, 1, 2, 0]
ANSWER = [None, 3, None, None, 4, None, 2, None, None, 3, None, None, 4, None, None, 2]


def compose(film):
    length = film["duration"] + 3
    beat = 60 / film["bpm"]
    bar, step = beat * 4, beat / 4
    wood, bronze, low, air, drum = (Bus(length) for _ in range(5))

    def weave(b, power, swing=0.012):
        notes = CHORD[BARS[b]][2]
        for i, k in enumerate(WEAVE):
            v = power * (1.0 if i % 4 == 0 else 0.62 if i % 2 == 0 else 0.48)
            wood.add(gambang(midi(notes[k]), v), b * bar + i * step + (swing if i % 2 else 0), 0.2, 0.32 * np.sin(i * 1.9))

    def pots(b, power):
        notes = CHORD[BARS[b]][2]
        for i, k in enumerate(ANSWER):
            if k is not None:
                bronze.add(kromong(midi(notes[k] + 12), power * (0.8 + 0.2 * (i % 3 == 0))), b * bar + i * step, 0.085, -0.45 if i % 2 else 0.4)

    def beats(b, power, fill=False):
        pattern = {0: "dung", 3: "tung", 4: "tak", 6: "tung", 8: "dung", 10: "dung", 12: "tak", 15: "tung"}
        if fill:
            pattern |= {13: "tung", 14: "tak"}
        for i, kind in pattern.items():
            drum.add(kendang(kind, power * (1 if i % 4 == 0 else 0.7)), b * bar + i * step + rng.uniform(-0.004, 0.004), 0.34, 0.08)
        for i in range(0, 16, 2):
            drum.add(kecrek(power * (0.9 if i % 4 == 2 else 0.5)), b * bar + i * step, 0.07, -0.3)

    def walk(b, power, rhythm=((0, 1.5), (1.5, 0.5), (2, 1.5), (3.5, 0.5))):
        root = CHORD[BARS[b]][1]
        for i, (at, long) in enumerate(rhythm):
            low.add(bass(midi(root + (7 if i % 4 == 3 else 0)), long * beat * 0.92, power), b * bar + at * beat, 0.24)

    def tune(start_bar, notes, power):
        """Notes as (midi, beats); None rests."""
        at, last = start_bar * bar, None
        for n, long in notes:
            if n is not None:
                bronze_dry.add(suling(midi(n), long * beat * 0.95, power, midi(last) if last and abs(last - n) < 6 else None), at, 0.15, 0.12)
            last = n
            at += long * beat

    bronze_dry = Bus(length)
    for b, name in enumerate(BARS):
        warm = {0: 520, 1: 620, 2: 760}.get(b, 1050)
        if 14 <= b < 18:
            warm = 480
        if b >= 21:
            warm = 1500
        air.add(pad(CHORD[name][0], bar, warm), b * bar, 0.17 if b < 3 else 0.15 if b < 21 else 0.2)

    # Clouds: a low gong and a few bronze drops. Street: the bars enter one layer at a time.
    low.add(gong(41.2), 0.05, 0.3)
    for at, n in ((3.1, 76), (4.4, 71), (5.6, 74), (6.6, 69)):
        bronze.add(kromong(midi(n + 12), 0.6), at, 0.07, rng.uniform(-0.6, 0.6))
    weave(3, 0.55)
    weave(4, 0.7), walk(4, 0.55)
    weave(5, 0.8), walk(5, 0.65), pots(5, 0.4)

    # The building: one bronze note per floor, climbing, then a held breath before it is finished.
    weave(6, 0.5), walk(6, 0.5, ((0, 3),))
    floors = [62, 64, 67, 69, 71, 74, 76, 79, 81, 83]
    for i, n in enumerate(floors):
        at = 17.5 + i * step * 1.25
        bronze.add(kromong(midi(n), 0.6 + i * 0.05), at, 0.13, -0.5 + i * 0.1)
        drum.add(kendang("dung" if i % 2 == 0 else "tung", 0.55 + i * 0.045), at, 0.26)
    low.add(gong(49.0), 8 * bar, 0.42)
    weave(8, 0.95), walk(8, 0.75), pots(8, 0.6), beats(8, 0.55)
    weave(9, 0.95), walk(9, 0.8), pots(9, 0.7), beats(9, 0.65, True)

    # Market: everything plays, the flute carries a tune.
    for b in range(10, 14):
        weave(b, 0.95), walk(b, 0.85), pots(b, 0.75), beats(b, 0.8, b == 13)
    tune(10, [(74, 1.5), (76, 0.5), (79, 1), (76, 1), (74, 1), (71, 0.5), (74, 0.5), (76, 2), (76, 0.5), (79, 0.5), (81, 1), (79, 0.5), (76, 0.5), (74, 1), (76, 1), (74, 0.5), (71, 0.5), (69, 2)], 0.95)

    # Rain: the band stops, only the low notes and stray drops remain.
    for b in range(14, 18):
        walk(b, 0.7, ((0, 3.4),))
        for _ in range(3):
            bronze.add(kromong(midi(rng.choice(CHORD[BARS[b]][2]) + 12), 0.5), b * bar + rng.integers(0, 16) * step, 0.055, rng.uniform(-0.8, 0.8))
    low.add(gong(41.2), 16 * bar, 0.26)

    # Evening: soft keys, the same tune slower, the drum far away.
    for b in range(18, 24):
        notes = CHORD[BARS[b]][2]
        for i, k in enumerate((0, 2, 3, 4, 3, 2, 1, 2)):
            air.add(np.repeat(keys(midi(notes[k] - (12 if i == 0 else 0)), beat * 0.9, 0.5 + 0.2 * (i % 4 == 0))[:, None], 2, 1), b * bar + i * beat / 2, 0.13)
        walk(b, 0.6 if b < 21 else 0.8, ((0, 2.4), (2.5, 1.4)))
        beats(b, 0.32 if b < 21 else 0.5)
    tune(18, [(None, 1), (74, 1), (76, 1), (79, 1), (81, 2.5), (79, 0.5), (76, 1), (74, 3), (None, 1)], 0.8)
    for b in range(21, 24):
        weave(b, 0.6 + 0.12 * (b - 21)), pots(b, 0.55)
    tune(21, [(74, 1.5), (76, 0.5), (79, 1), (81, 1), (83, 2.5), (81, 0.5), (79, 1), (81, 2), (79, 1), (76, 1)], 1.0)

    # Closing chord
    low.add(gong(49.0), 24 * bar, 0.42)
    for i, n in enumerate((67, 71, 74, 79)):
        air.add(np.repeat(keys(midi(n), 3, 0.8)[:, None], 2, 1), 24 * bar + i * 0.05, 0.15)
        bronze.add(kromong(midi(n + 12), 0.7), 24 * bar + 0.3 + i * step * 2, 0.08, -0.4 + i * 0.27)

    hall, small = room(2.6, 5200, 3), room(0.9, 7000, 4)
    mix = wood.x + reverb(wood.x, small) * 0.22 + bronze.x + reverb(bronze.x, hall) * 0.5 + bronze_dry.x * 0.8 + reverb(bronze_dry.x, hall) * 0.55
    mix += air.x + reverb(air.x, hall) * 0.3 + low.x + drum.x + reverb(drum.x, small) * 0.16
    # The breath before the finished building: everything lets go for the last beat.
    t = np.arange(len(mix)) / SR
    hush = np.interp(t, [19.32, 19.46, 19.96, 20.0], [1, 0.05, 0.05, 1])
    return (mix * hush[:, None]).astype("float32")


def street(film):
    """Everything heard on location, scene by scene."""
    length = film["duration"] + 3
    out, wet = Bus(length), Bus(length)

    def bed(a, b, gain, low=70, high=900, soft=0.6):
        n = b - a
        x = np.stack([band(np.cumsum(noise(n)) * 0.02, low, high) for _ in range(2)], axis=1)
        x /= np.sqrt(np.mean(x**2)) + 1e-9
        out.add(fade(x * wander(n, 0.8, 0.7, 1.2)[:, None], soft, soft), a, gain)

    def traffic(a, b, per_second, gain, moto=0.65, damp=0.0):
        for at in np.sort(rng.uniform(a - 0.6, b - 1.2, int((b - a) * per_second))):
            kind = "moto" if rng.random() < moto else "car"
            y, pan = passing(rng.uniform(1.8, 3.0), rng.uniform(62, 128) if kind == "moto" else rng.uniform(38, 64), kind, damp)
            start = max(at, a)
            skip = int((start - at) * SR)
            end = len(y) if at + len(y) / SR < b else max(skip + 1, int((b - at) * SR))
            out.add(fade(y[skip:end], 0.05, 0.12), start, gain * rng.uniform(0.5, 1), pan[skip:end])

    # Above the clouds: wind, then the city from far below, with a few morning birds
    wind = np.stack([band(noise(8), 160, 700) for _ in range(2)], axis=1)
    out.add(fade(wind * (wander(8, 0.9, 0.3, 1) * np.interp(seconds(8), [0, 2, 7.5, 8], [0.9, 1, 0.25, 0]))[:, None], 0.05, 0.4), 0, 0.12)
    bed(3.5, 7.5, 0.028, 60, 420, 1.6)
    for at in (5.2, 5.6, 6.3, 6.9, 8.1, 8.6, 10.2, 12.7):
        t = seconds(0.13)
        f = rng.uniform(2700, 4200)
        for k in range(rng.integers(2, 5)):
            wet.add(fade(np.sin(2 * np.pi * np.cumsum(f + 900 * np.sin(2 * np.pi * 14 * t)) / SR), 0.02, 0.05), at + k * 0.16, 0.012, rng.uniform(-0.8, 0.8))

    # Morning road
    bed(7.5, 15, 0.05)
    traffic(7.5, 15, 1.9, 0.5)
    for at, f in ((9.0, 430), (12.4, 515), (13.9, 430)):
        wet.add(horn(f, 2 if f < 500 else 1), at, 0.05, rng.uniform(-0.7, 0.7))

    # Building site: steel on every floor, over the same street
    bed(15, 25, 0.035)
    traffic(15, 25, 0.9, 0.3)
    for i in range(10):
        at = 17.5 + i * 60 / film["bpm"] / 4 * 1.25
        wet.add(clank(rng.uniform(620, 1500)), at + rng.uniform(0, 0.02), 0.085, rng.uniform(-0.7, 0.7))
        wet.add(clank(rng.uniform(1500, 2600)), at + 0.09, 0.04, rng.uniform(-0.7, 0.7))
    t = seconds(2.2)
    rise = band(noise(2.2), 300, 5000) * (t / 2.2) ** 2.4
    out.add(fade(rise, 0.1, 0.03), 17.2, 0.10)
    for at, n in ((21.4, 1), (23.2, 2)):
        wet.add(horn(470, n), at, 0.035, 0.5)

    # Footbridge, then the shop fronts: closer voices, softer engines
    bed(25, 35, 0.03)
    traffic(25, 30, 1.3, 0.34)
    traffic(30, 35, 0.8, 0.2)
    out.add(murmur(5.2, 18), 25, 0.24)
    out.add(murmur(5.3, 30), 29.9, 0.42)
    for i in range(30):
        s = band(noise(0.05), 180, 1300) * np.exp(-seconds(0.05) / 0.011)
        wet.add(s, 25.1 + i * 0.327 + rng.uniform(-0.05, 0.05), 0.045, rng.uniform(-0.5, 0.5))
    wet.add(airbrake(), 27.3, 0.05, -0.6)

    # Rain: under the bridge it drums on the metal roof; outside it opens up
    out.add(fade(rainfall(5.3, False), 0.06, 0.3), 34.9, 1.0)
    out.add(fade(rainfall(5.6, True), 0.2, 0.5), 39.8, 1.25)
    out.add(murmur(4.8, 9), 35.1, 0.12)
    traffic(35, 45, 0.8, 0.34, 0.5, 1.0)
    out.add(thunder(False), 36.15, 0.34)
    out.add(thunder(True), 41.85, 0.62)

    # Night on a wet road
    bed(45, 52.5, 0.032)
    traffic(45, 52.5, 1.5, 0.42, 0.55, 1.0)
    wet.add(airbrake(), 47.0, 0.09, 0.4)
    wet.add(horn(430, 2), 49.6, 0.04, -0.5)
    out.add(fade(rainfall(7, True), 0.3, 3), 45, 0.10)

    # Rising: the street falls away and the wind returns
    bed(52.5, 62, 0.03, 60, 500, 1.4)
    traffic(52.5, 56, 1.0, 0.2, 0.55, 0.6)
    wind = np.stack([band(noise(10), 140, 520) for _ in range(2)], axis=1)
    out.add(fade(wind * wander(10, 0.7, 0.3, 1)[:, None], 3.5, 3), 54, 0.07)
    return (out.x + wet.x * 0.8 + reverb(wet.x, room(1.5, 5200, 8)) * 0.55).astype("float32")


# ---------------------------------------------------------------- voice
def ffmpeg():
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def decode(path, rate=SR):
    raw = subprocess.run([ffmpeg(), "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(rate), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype="<f4").copy()


def plain(word):
    return re.sub(r"[^a-z0-9]", "", word.lower())


def spelled(n):
    """A whole number below ten thousand in Indonesian words."""
    ones = "nol satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas".split()
    if n < 12:
        return ones[n]
    if n < 20:
        return f"{ones[n - 10]} belas"
    for size, name, single in ((1000, "ribu", "seribu"), (100, "ratus", "seratus"), (10, "puluh", "sepuluh")):
        if n >= size:
            head = single if n < 2 * size else f"{spelled(n // size)} {name}"
            return head + (f" {spelled(n % size)}" if n % size else "")


def alike(text, heard):
    """How much of a line was understood, 0 to 1. Speech recognition writes numbers as digits."""
    words = lambda t: plain(re.sub(r"\d+", lambda m: spelled(int(m.group())) if len(m.group()) < 5 else m.group(), t))
    return difflib.SequenceMatcher(None, words(text), words(heard)).ratio()


def match_words(text, heard, length):
    """Give every written word a time, using what speech recognition heard where the two agree.

    `heard` is a list of (word, from, to). Words it missed are placed between their neighbours.
    """
    written = text.split()
    times = [None] * len(written)
    a, b = [plain(w) for w in written], [plain(w) for w, _, _ in heard]
    for block in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(block.size):
            times[block.a + k] = (float(heard[block.b + k][1]), float(heard[block.b + k][2]))
    i = 0
    while i < len(written):
        if times[i]:
            i += 1
            continue
        j = i
        while j < len(written) and not times[j]:
            j += 1
        start = times[i - 1][1] if i else 0.0
        stop = times[j][0] if j < len(written) else length
        edges = np.concatenate([[0], np.cumsum([len(w) + 2 for w in written[i:j]])])
        edges = start + edges / edges[-1] * max(stop - start, 0.05)
        for k in range(i, j):
            times[k] = (float(edges[k - i]), float(edges[k - i + 1]))
        i = j
    return [(w, *t) for w, t in zip(written, times)]


def record(film, folder):
    """Speak every line with the offline voice engine this computer already has."""
    folder.mkdir(parents=True, exist_ok=True)
    python = os.environ.get("FILM_TTS_PYTHON", "D:/DevCache/yt-suara/venv/Scripts/python.exe")
    model = os.environ.get("FILM_TTS_MODEL", "D:/DevCache/yt-suara/unduhan/supertonic-3")
    voice = film["voice"]
    jobs = [{"text": line.get("say", line["text"]), "voice": voice["name"], "speed": line.get("speed", voice.get("speed", 1)), "out": str(folder / f"line-{i}.wav")} for i, line in enumerate(film["lines"], 1)]
    plan = folder / "plan.json"
    plan.write_text(json.dumps({"model": model, "steps": 12, "jobs": jobs}, ensure_ascii=False), encoding="utf8")
    subprocess.run([python, "-X", "utf8", str(Path(__file__).with_name("speak.py")), str(plan)], check=True)


HINT = "Cililitan, PGC, HP, kios, neduh."  # names that speech recognition should expect


def listen(film, folder):
    """Transcribe the recordings: word times for the subtitles, and a check that they can be understood."""
    from faster_whisper import WhisperModel

    ear = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=5, local_files_only=True)
    for i, line in enumerate(film["lines"], 1):
        parts, _ = ear.transcribe(decode(folder / f"line-{i}.wav", 16000), language="id", beam_size=3, word_timestamps=True, initial_prompt=film.get("hint", HINT))
        words = [(w.word.strip(), w.start, w.end) for part in parts for w in part.words]
        score = alike(line["text"], " ".join(w for w, _, _ in words))
        (folder / f"line-{i}.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf8")
        print(f"  jelas {score:4.0%}  terdengar: {' '.join(w for w, _, _ in words)}")


def announcer(x, tone):
    """From a crackling station loudspeaker (tone 1) to a person beside you (tone 0)."""
    clean = band(x, 85) + 0.18 * band(x, 2600, 9000)
    horn_ = np.tanh(band(x, 430, 3300, 3) * 5.5) * 0.36
    dry = clean * (1 - tone) ** 0.7 + horn_ * tone**0.8
    pad_ = np.concatenate([dry, np.zeros(int(1.4 * SR))])
    for gap, g in ((0.13, 0.42), (0.27, 0.24), (0.41, 0.12)):
        k = int(gap * SR)
        pad_[k:k + len(dry)] += band(dry, 500, 2600) * g * tone
    return pad_


def voices(film, folder):
    length = film["duration"] + 3
    bus, lines, problems = Bus(length), [], []
    for i, line in enumerate(film["lines"], 1):
        x = decode(folder / f"line-{i}.wav")
        loud = np.flatnonzero(np.abs(x) > 0.012)
        lead, tail = loud[0] / SR, loud[-1] / SR
        x = x[loud[0]: loud[-1] + int(0.05 * SR)]
        x *= 0.085 / np.sqrt(np.mean(x**2))
        timing = folder / f"line-{i}.json"
        heard = json.loads(timing.read_text(encoding="utf8")) if timing.exists() else []
        words = match_words(line["text"], [(w, a - lead, b - lead) for w, a, b in heard], tail - lead)
        at = line["at"]
        bus.add(announcer(x, line.get("tone", 0.0)), at, 1.0)
        end = at + tail - lead
        lines.append({"from": at, "to": round(end, 3), "words": [{"text": w, "from": round(at + max(a, 0), 3), "to": round(at + b, 3)} for w, a, b in words]})
        if i < len(film["lines"]) and end > film["lines"][i]["at"] - 0.15:
            problems.append(f"baris {i} selesai {end:.2f}, menabrak baris {i + 1}")
        print(f"  {at:5.1f}-{end:5.2f}  {line['text']}")
    space = room(1.1, 5200, 12)
    far = np.interp(np.arange(len(bus.x)) / SR, *film["voice"].get("room", [[0, 15, 36, 54], [0.42, 0.26, 0.16, 0.12]]))
    return (bus.x + reverb(bus.x, space) * far[:, None]).astype("float32"), lines, problems


# ---------------------------------------------------------------- mix
def follow(x, attack=0.05, release=0.4):
    """Smoothed loudness of the voice, used to make room for it."""
    hop = SR // 200
    e = np.sqrt(np.mean(x[: len(x) // hop * hop].reshape(-1, hop, 2) ** 2, axis=(1, 2)))
    out, y = np.zeros_like(e), 0.0
    for i, v in enumerate(e):
        k = 1 - np.exp(-1 / 200 / (attack if v > y else release))
        y += (v - y) * k
        out[i] = y
    return np.interp(np.arange(len(x)) / hop, np.arange(len(out)), out)


def limit(x, top=0.86):
    """Look-ahead limiter: peaks are turned down smoothly instead of being cut off."""
    from scipy.ndimage import maximum_filter1d, uniform_filter1d

    peak = maximum_filter1d(np.abs(x).max(axis=1), int(0.006 * SR))
    gain = np.minimum(1, top / np.maximum(peak, 1e-6))
    gain = -maximum_filter1d(-gain, int(0.012 * SR))
    return x * uniform_filter1d(gain, int(0.010 * SR))[:, None]


def write_wav(path, x):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def loudness(path):
    text = subprocess.run([ffmpeg(), "-hide_banner", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, encoding="utf8", errors="replace").stderr
    summary = text[text.rfind("Summary:"):]
    pick = lambda key: float(summary.split(key)[1].split()[0])
    return pick("I:"), pick("Peak:"), pick("LRA:")


def bells(film):
    """The station bell before the first line and at the closing card."""
    bell = Bus(film["duration"] + 3)
    bell.add(chime((74, 71, 67)), 0.85, 0.11)
    bell.add(chime((67, 71, 74), 0.36), film["scenes"][-1]["start"] + 1.9, 0.055)
    return bell.x + reverb(bell.x, room(2.2, 4200, 21)) * 0.6


def score(film):
    """Music, location sound and bells; the first two come from the film's own file when it has one."""
    own = f"sound_{film['id']}"
    if importlib.util.find_spec(own):
        module = importlib.import_module(own)
        return module.compose(film), module.street(film), 0.0
    return compose(film), street(film), bells(film)


def build(film_id, keep_voice=False):
    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    home = ROOT / "artifacts" / "film" / film_id
    folder = home / "voice"
    if not keep_voice or not (folder / "line-1.wav").exists():
        record(film, folder)
    if not keep_voice or not (folder / "line-1.json").exists():
        listen(film, folder)
    talk, lines, problems = voices(film, folder)
    (home / "voice.json").write_text(json.dumps(lines, ensure_ascii=False, indent=1), encoding="utf8")

    music, place, bell = score(film)
    duck = np.clip(follow(talk) / 0.05, 0, 1)[:, None]
    mix = talk * 1.25 + music * 0.95 * (1 - 0.52 * duck) + place * (1 - 0.42 * duck) + bell
    n = int(film["duration"] * SR)
    mix = band(mix[:n], 28)
    mix[-int(0.6 * SR):] *= np.linspace(1, 0, int(0.6 * SR))[:, None]
    out = home / "sound.wav"
    write_wav(out, limit(mix))
    for _ in range(2):  # bring the whole film to the level social platforms expect
        now, _, _ = loudness(out)
        mix *= 10 ** ((-14.3 - now) / 20)
        write_wav(out, limit(mix))
    total, peak, spread = loudness(out)
    if peak > -1:  # the AAC sound inside a video swings about one decibel higher than this file
        write_wav(out, limit(mix, 0.86 * 10 ** ((-2.2 - peak) / 20)))
        total, peak, spread = loudness(out)
    print(f"{out.relative_to(ROOT)}: {total:.1f} LUFS, puncak {peak:.1f} dBTP, rentang {spread:.1f} LU")
    parts = " ".join(f"{s['id']} {level(limit(mix)[int(s['start'] * SR):int((film['scenes'][i + 1]['start'] if i + 1 < len(film['scenes']) else film['duration']) * SR)]):.0f}" for i, s in enumerate(film["scenes"]))
    print("dB per adegan:", parts)
    for p in problems:
        print("!", p)
    return problems


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(1 if build(sys.argv[1], "--mix" in sys.argv) else 0)
