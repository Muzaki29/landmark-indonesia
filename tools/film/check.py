"""Inspect a finished film before anyone watches it.

    python -X utf8 tools/film/check.py pgc            the final film
    python -X utf8 tools/film/check.py pgc --draft    the preview
    python -X utf8 tools/film/check.py pgc --listen   also transcribe the final mix

Looks for black or frozen pictures, single-frame jumps, cuts in the wrong place,
sound that is too loud or missing, and narration buried under the music.
"""

from __future__ import annotations

import difflib
import json
import subprocess
import sys

import numpy as np

from sound import SR, decode, ffmpeg, level, loudness, plain
from studio import FILMS, ROOT

W, H = 72, 128


def small_frames(path):
    raw = subprocess.run([ffmpeg(), "-v", "error", "-i", str(path), "-vf", f"scale={W}:{H}:flags=area", "-pix_fmt", "gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype("float32")


def picture_faults(frames, fps, cuts, ending):
    """Problems in the picture as (second, text). `cuts` are the seconds where a hard cut is expected."""
    faults = []
    bright = frames.mean(axis=(1, 2))
    step = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2))
    near_cut = np.zeros(len(step), bool)
    for c in cuts:
        k = round(c * fps) - 1
        near_cut[max(0, k - 1):k + 2] = True
    dark = np.flatnonzero(bright[: round(ending * fps)] < 5)
    if len(dark):
        faults.append((dark[0] / fps, f"layar hitam, {len(dark)} frame"))
    still = 0
    for i, s in enumerate(step):
        still = still + 1 if s < 0.02 else 0
        if still == round(fps * 0.5) and i / fps < ending:
            faults.append(((i - still + 1) / fps, "gambar beku setengah detik"))
    for i in range(2, len(step) - 2):
        around = np.median(np.concatenate([step[max(0, i - 6):i - 1], step[i + 2:i + 7]]))
        # A pop is one frame that jumps away and is not part of a cut or a flash that lasts.
        if not near_cut[i] and step[i] > 3.5 and step[i] > around * 5 + 1:
            faults.append(((i + 1) / fps, f"lompatan gambar ({step[i]:.1f}, biasanya {around:.1f})"))
    for c in cuts:
        k = round(c * fps) - 1
        if 0 <= k < len(step) and step[k] < 4:
            faults.append((c, f"potongan adegan tidak terlihat ({step[k]:.1f})"))
    return faults


def sound_faults(x, film):
    faults = []
    hop = SR // 10
    quiet = np.sqrt(np.mean(x[: len(x) // hop * hop].reshape(-1, hop) ** 2, axis=1)) < 0.0006
    run = 0
    for i, q in enumerate(quiet[:-15]):
        run = run + 1 if q else 0
        if run == 8:
            faults.append(((i - 7) / 10, "hening total hampir satu detik"))
    return faults


def check(film_id, draft=False, listen=False):
    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    path = FILMS / film_id / (f"{film_id}-draf.mp4" if draft else f"{film_id}.mp4")
    fps, cuts = film["fps"], [s["start"] for s in film["scenes"][1:] if not s.get("same_shot")] + film.get("cuts", [])
    frames = small_frames(path)
    expected = round(film["duration"] * fps)
    flashes = film.get("flashes", [])
    faults = [f for f in picture_faults(frames, fps, cuts, film["duration"] - 0.6) if not any(0 <= f[0] - at < 0.5 for at in flashes)]
    if abs(len(frames) - expected) > 1:
        faults.append((0, f"jumlah frame {len(frames)}, seharusnya {expected}"))
    mix = decode(path)
    faults += sound_faults(mix, film)
    total, peak, spread = loudness(path)
    if not -16 <= total <= -12.5:
        faults.append((0, f"kekerasan {total:.1f} LUFS, sebaiknya sekitar -14"))
    if peak > -0.3:
        faults.append((0, f"puncak {peak:.1f} dBTP terlalu dekat ke 0"))
    print(f"{path.name}: {len(frames)} frame, {len(frames) / fps:.1f} detik, {path.stat().st_size / 1e6:.1f} MB, {total:.1f} LUFS, puncak {peak:.1f} dBTP, rentang {spread:.1f} LU")
    for a, b in zip(film["scenes"], film["scenes"][1:] + [{"start": film["duration"]}]):
        part = mix[int(a["start"] * SR): int(b["start"] * SR)]
        light = frames[round(a["start"] * fps): round(b["start"] * fps)].mean()
        print(f"  {a['id']:8s} terang {light:5.1f}   suara {level(part):6.1f} dB")
    if listen:
        from faster_whisper import WhisperModel

        ear = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=5, local_files_only=True)
        lines = json.loads((FILMS / film_id / "voice.json").read_text(encoding="utf8"))
        for line, want in zip(lines, film["lines"]):
            clip = decode(path, 16000)[int(max(0, line["from"] - 0.3) * 16000): int((line["to"] + 0.4) * 16000)]
            heard = " ".join(s.text.strip() for s in ear.transcribe(clip, language="id", beam_size=3, initial_prompt="Cililitan, PGC, HP, kios, neduh.")[0])
            score = difflib.SequenceMatcher(None, plain(want["text"]), plain(heard)).ratio()
            print(f"  narasi {score:4.0%}  {heard}")
            if score < 0.8:
                faults.append((line["from"], f"narasi sulit dipahami: {want['text']}"))
    for second, text in sorted(faults):
        print(f"! {second:5.2f} dtk: {text}")
    print("PASS" if not faults else f"FAIL: {len(faults)} temuan")
    return faults


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(1 if check(sys.argv[1], "--draft" in sys.argv, "--listen" in sys.argv) else 0)
