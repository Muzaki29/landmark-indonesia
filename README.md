# Indonesia 3D Landmarks

An interactive digital heritage exhibition built with React, TypeScript, React Three Fiber, and procedural geometry.

The current collection contains three province entries:

- DKI Jakarta / Monumen Nasional — interactive 3D study with source-backed content.
- Daerah Istimewa Yogyakarta / Tugu Pal Putih — interactive procedural 3D study with source-backed content.
- Sumatera Barat / Jam Gadang — interactive procedural 3D study with source-backed content.

Landmark content and source status live in `src/data/heritage.ts`. A source marked `verified` may support displayed facts; `further-reading` remains separate and is not treated as evidence.

## TMII stamp game

`/id/stempel-tmii` and `/en/tmii-stamps` hold a small game in `src/stamps/`: find twelve museums on a 3D model of Taman Mini Indonesia Indah by their clues and stamp a passport. It is fan-made, not an official TMII product. Progress stays in the browser. Each address has a small HTML page of its own (`id/stempel-tmii/index.html`, `en/tmii-stamps/index.html`), so that shared links show the game's title and picture.

- The model comes from `src/stamps/park.json`, which `python tools/stamps/build_map.py` makes from an OpenStreetMap extract (© OpenStreetMap contributors, ODbL; the credit is on the first screen).
- Footprints, roads and water follow the map. Heights are drawn larger than in reality, trees are scattered wherever the map leaves room, the aircraft and locomotive stand at approximate places, and the entrance road in the west is left out.
- Every museum fact links to its source on the card and in `src/stamps/museums.ts`. The stamps are drawings of our own, not the stamps used at TMII.

## Development

```bash
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Each landmark is lazy-loaded in its own scene. Confirmed public dimensions are separated from interpretive model proportions in the landmark configuration files; every diorama remains a visual study rather than an architectural survey.
