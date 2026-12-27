"""Render a film to MP4 in short pieces that survive an interruption.

    python -X utf8 tools/film/render.py pgc                      final, 1080x1920
    python -X utf8 tools/film/render.py pgc --draft              quick preview, 540x960
    python -X utf8 tools/film/render.py pgc --redo hujan,malam   render only these scenes again

Pieces that already exist are kept, so running the same command again continues
where it stopped. Pass --redo after changing a scene.

A film with "layers" in its film.json is drawn without words. Place names,
subtitles and the closing card are a layer of their own, made again every time;
after a change of the narration the same command only takes a few minutes.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import time
from pathlib import Path

from sound import SR, ffmpeg
from studio import ROOT, Studio

def encoder(path, fps):
    return subprocess.Popen([
        ffmpeg(), "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", str(fps), "-i", "-",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "9", "-pix_fmt", "yuv444p", "-g", "15", "-f", "mp4", str(path),
    ], stdin=subprocess.PIPE)


def render(film_id, width, height, samples, tag, redo=(), first=0, last=None):
    film = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))
    home, fps = ROOT / "artifacts" / "film" / film_id, film["fps"]
    total, piece = round(film["duration"] * fps), round(240 / film["bpm"] * fps)  # one bar of music
    layers = film.get("layers", False)
    folder = home / (f"gambar-{tag}" if layers else f"pieces-{tag}")
    folder.mkdir(parents=True, exist_ok=True)
    scenes = film["scenes"]

    def scene_of(frame):
        return [s["id"] for s in scenes if s["start"] * fps <= frame][-1]

    pieces = list(range(0, total, piece))
    todo = [p for p in pieces if first <= p / fps < (last or film["duration"]) and (not (folder / f"{p:05d}.mp4").exists() or scene_of(p) in redo)]
    print(f"{len(pieces) - len(todo)} dari {len(pieces)} potongan sudah ada, {len(todo)} dikerjakan", flush=True)
    if todo:
        inbox = []
        with Studio(film_id, width, height, lambda _, data: inbox.append(data)) as studio:
            began, done = time.time(), 0
            for p in todo:
                part = folder / f"{p:05d}.part"
                video = encoder(part, fps)
                for frame in range(p, min(p + piece, total)):
                    studio.call("([f, n, words]) => window.film.then(x => { x.draw(f, n, words) })", [frame, samples, not layers])
                    studio.grab("frame", quality=0.97)
                    video.stdin.write(inbox.pop())
                video.stdin.close()
                if video.wait():
                    raise SystemExit(f"ffmpeg gagal di potongan {p}")
                part.replace(folder / f"{p:05d}.mp4")
                done += 1
                spent = time.time() - began
                print(f"{done}/{len(todo)}  {scene_of(p):8s} {p / fps:5.1f}s  sisa ±{spent / done * (len(todo) - done) / 60:.0f} menit", flush=True)
            for e in dict.fromkeys(studio.errors):
                text = "\n".join(line for line in e.splitlines() if "X4122" not in line and "404" not in line)
                if text:
                    print("!", text[:600])
    if any(not (folder / f"{p:05d}.mp4").exists() for p in pieces):
        print("belum lengkap, video akhir belum digabung")
        return None
    return join(film, home, folder, pieces, tag, write(film, home, width, height, tag) if layers else None)


def write(film, home, width, height, tag):
    """The layer of words as a video with transparency."""
    out, inbox = home / f"tulisan-{tag}.mov", []
    with Studio(film["id"], width, height, lambda _, data: inbox.append(data)) as studio:
        video = subprocess.Popen([ffmpeg(), "-v", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", str(film["fps"]), "-i", "-", "-c:v", "copy", "-f", "mov", str(out)], stdin=subprocess.PIPE)
        for frame in range(round(film["duration"] * film["fps"])):
            studio.call("f => window.film.then(x => { x.letters(f) })", frame)
            studio.grab("letters", "image/png")
            video.stdin.write(inbox.pop())
        video.stdin.close()
        if video.wait():
            raise SystemExit("ffmpeg gagal pada lapisan tulisan")
    print(f"tulisan: {out.stat().st_size / 1e6:.0f} MB", flush=True)
    return out


def join(film, home, folder, pieces, tag, words=None):
    listing = folder / "list.txt"
    listing.write_text("".join(f"file '{p:05d}.mp4'\n" for p in pieces), encoding="utf8")
    out = home / (f"{film['id']}-draf.mp4" if tag == "draf" else f"{film['id']}.mp4")
    sound = home / "sound.wav"
    quality = ["-crf", "24", "-preset", "veryfast"] if tag == "draf" else ["-crf", "16", "-preset", "slow"]
    colour = "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
    picture = ["-vf", colour]
    if words:
        picture = ["-filter_complex", f"[0:v]format=gbrp[a];[a][{1 + sound.exists()}:v]overlay=format=gbrp[b];[b]{colour}[v]", "-map", "[v]", *(["-map", "1:a"] if sound.exists() else [])]
    subprocess.run([
        ffmpeg(), "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), *(["-i", str(sound)] if sound.exists() else []), *(["-i", str(words)] if words else []),
        *picture, "-c:v", "libx264", *quality, "-profile:v", "high",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-c:a", "aac", "-b:a", "256k", "-ar", str(SR), "-t", str(film["duration"]), "-movflags", "+faststart", str(out),
    ], check=True)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size / 1e6:.1f} MB")
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("film")
    a.add_argument("--draft", action="store_true")
    a.add_argument("--samples", type=int)
    a.add_argument("--redo", default="")
    a.add_argument("--first", type=float, default=0, help="second to start at")
    a.add_argument("--last", type=float, help="second to stop at")
    o = a.parse_args()
    w, h, n, tag = (540, 960, 4, "draf") if o.draft else (1080, 1920, 16, "akhir")
    render(o.film, w, h, o.samples or n, tag, set(filter(None, o.redo.split(","))), o.first, o.last)
