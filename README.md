# Sea Report

A phone-first dashboard for planning sea sports: wind, water temperature, tides and weather, with go/no-go ratings for kitesurfing, snorkelling, freediving and scuba. The first spot is Dahab, Egypt.

Forecast data comes live from [Open-Meteo](https://open-meteo.com) (free, no API key).

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Install on a phone

Open the site and choose **Add to Home Screen** (Safari: Share menu; Chrome: ⋮ menu). `sw.js` caches the app files so it opens without signal, and `app.js` shows the last saved forecast when offline. After changing app files, bump `VERSION` in `sw.js` to clear old caches. Icons are drawn by `scripts/make_icons.py`.

## Add a spot

Add an entry to `SPOTS` in `app.js` with its coordinates, the bearing the beach faces (`shoreFacing`) and its dive/kite sites.

## Tune the ratings

Each sport's scoring rules live in `SPORTS` in `app.js`.

## claude.ai artifact build

`python3 scripts/build_artifact.py` writes `dist/sea-report.html`: one file with the current forecast baked in, for places that can't call outside APIs.
