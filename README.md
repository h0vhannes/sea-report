# Sea Report

A phone-first dashboard for planning sea sports: wind, water temperature, tides and weather, with go/no-go ratings for kitesurfing, snorkelling, freediving and scuba. The first spot is Dahab, Egypt.

Forecast data comes live from [Open-Meteo](https://open-meteo.com) (free, no API key).

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Add a spot

Add an entry to `SPOTS` in `app.js` with its coordinates, the bearing the beach faces (`shoreFacing`) and its dive/kite sites.

## Tune the ratings

Each sport's scoring rules live in `SPORTS` in `app.js`.

## claude.ai artifact build

`python3 scripts/build_artifact.py` writes `dist/sea-report.html`: one file with the current forecast baked in, for places that can't call outside APIs.
