"""Make two smaller copies of a finished film.

    python -X utf8 tools/film/share.py tmii

Writes  artifacts/film/<id>/<id>-instagram.mp4  1080x1920, about 6 Mbit/s, for uploading
        artifacts/film/<id>/<id>-ringan.mp4     720x1280, below 10 MB, for chats and small upload limits
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile

from sound import SR, ffmpeg
from studio import FILMS, ROOT


def copy(source, out, width, height, video, audio):
    """Two passes, so that the bits go to the scenes that need them. Rates in kbit/s."""
    with tempfile.TemporaryDirectory() as folder:
        for run in (1, 2):
            subprocess.run([
                ffmpeg(), "-v", "error", "-y", "-i", str(source), "-vf", f"scale={width}:{height}:flags=lanczos", "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-pix_fmt", "yuv420p",
                "-b:v", f"{video}k", "-maxrate", f"{video * 2}k", "-bufsize", f"{video * 4}k", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-pass", str(run), "-passlogfile", f"{folder}/pass",
                *(["-an", "-f", "null", "-"] if run == 1 else ["-c:a", "aac", "-b:a", f"{audio}k", "-ar", str(SR), "-movflags", "+faststart", str(out)]),
            ], check=True)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size / 1e6:.1f} MB", flush=True)


def share(film_id):
    seconds = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))["duration"]
    source, limit, audio = FILMS / film_id / f"{film_id}.mp4", 9.6e6, 96
    copy(source, FILMS / film_id / f"{film_id}-ringan.mp4", 720, 1280, int(limit * 8 / seconds / 1000 - audio), audio)
    copy(source, FILMS / film_id / f"{film_id}-instagram.mp4", 1080, 1920, 5850, 192)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    share(sys.argv[1])
