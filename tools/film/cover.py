"""Make the cover pictures of a film: one tall for Reels, one wide for the web.

    python -X utf8 tools/film/cover.py pgc 41.62 CILILITAN "PGC, Jakarta Timur"
"""

from __future__ import annotations

import json
import sys

from studio import FILMS, ROOT, Studio


def cover(film_id, second, title, sub, samples=48):
    fps = json.loads((ROOT / "film" / film_id / "film.json").read_text(encoding="utf8"))["fps"]
    for name, w, h in (("tegak", 1080, 1920), ("lebar", 1920, 1080)):
        path = FILMS / film_id / f"{film_id}-sampul-{name}.jpg"
        with Studio(film_id, w, h, lambda _, data, path=path: path.write_bytes(data)) as studio:
            studio.call("([f, n, a, b]) => window.film.then(x => { x.cover(f, n, a, b) })", [round(second * fps), samples, title, sub])
            studio.grab("cover", quality=0.94)
        print(path.relative_to(ROOT), f"{path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    cover(sys.argv[1], float(sys.argv[2]), sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else "")
