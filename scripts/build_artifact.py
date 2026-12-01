#!/usr/bin/env python3
"""Bundle Sea Report into one HTML page with the forecast baked in.

claude.ai artifacts cannot call outside APIs, so this fetches the current
Open-Meteo forecast for every spot and embeds it. Re-run and republish to
refresh the data.

    python3 scripts/build_artifact.py   ->  dist/sea-report.html
"""
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "sea-report.html"

# Keep in sync with SPOTS in app.js
SPOTS = {"dahab": (28.4936, 34.5136)}

FORECAST = {
    "timezone": "auto", "forecast_days": 7, "wind_speed_unit": "kn",
    "current": "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m",
    "hourly": "temperature_2m,apparent_temperature,precipitation_probability,cloud_cover,uv_index,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m",
    "daily": "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
}
MARINE = {
    "timezone": "auto", "forecast_days": 7, "cell_selection": "sea",
    "hourly": "sea_surface_temperature,wave_height,wave_period,wave_direction,sea_level_height_msl",
}


def get(url, params, tries=4):
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(f"{url}?{urllib.parse.urlencode(params)}", timeout=30) as r:
                return json.load(r)
        except OSError:
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1))


def snapshot():
    out = {}
    for sid, (lat, lon) in SPOTS.items():
        loc = {"latitude": lat, "longitude": lon}
        out[sid] = {
            "forecast": get("https://api.open-meteo.com/v1/forecast", {**loc, **FORECAST}),
            "marine": get("https://marine-api.open-meteo.com/v1/marine", {**loc, **MARINE}),
            "fetchedAt": int(time.time() * 1000),
        }
    return out


# Artifact pages are wrapped in a skeleton that already pads :root by the
# safe-area insets, so the sticky header sits below that instead of adding it.
ARTIFACT_CSS = """
.topbar { top: env(safe-area-inset-top, 0px); padding-top: 10px; }
body::before { content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 10; background: var(--bg); }
"""


def main():
    html = (ROOT / "index.html").read_text()
    css = (ROOT / "styles.css").read_text()
    js = (ROOT / "app.js").read_text()
    body = re.search(r"<body>(.*?)<script", html, re.S).group(1)
    data = json.dumps(snapshot(), separators=(",", ":")).replace("<", "\\u003c")
    assert "</script" not in js.lower()

    page = f"""<title>Sea Report</title>
<style>
{css}
{ARTIFACT_CSS}
</style>
{body.strip()}
<script>window.SEA_SNAPSHOT = {data};</script>
<script>
{js}
</script>
"""
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(page)
    print(f"Wrote {OUT.relative_to(ROOT)} ({len(page) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
