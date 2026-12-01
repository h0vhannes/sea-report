/* Sea Report — quick sea conditions for water sports.
   Data: Open-Meteo forecast + marine APIs (free, no key). */
'use strict';

/* ================= Config ================= */

const SPOTS = [
  {
    id: 'dahab', name: 'Dahab', country: 'Egypt · Red Sea',
    lat: 28.4936, lon: 34.5136,
    // Bearing the beach faces (wind FROM this direction is onshore).
    shoreFacing: 100,
    links: [
      ['Windguru forecast', 'https://www.windguru.cz/12'],
      ['Windfinder forecast', 'https://www.windfinder.com/forecast/dahab'],
      ['Assala weather station', 'https://info.dahab.pro/en/meteo-24'],
      ['Tide table', 'https://www.tide-forecast.com/locations/Dahab/tides/latest'],
    ],
    // Measured wind from the Assala station (info.dahab.pro), published on
    // Adafruit IO. Its feeds are not public yet (no-key reads return
    // "not found"), so live readings stay off: set `feed` to enable once the
    // owner makes the feeds public. Values arrive in m/s.
    station: {
      name: 'Assala station',
      page: 'https://info.dahab.pro/en/meteo-24',
      feed: null,
      // feed: {
      //   base: 'https://io.adafruit.com/api/v2/dahabweather/feeds',
      //   speed: 'dahab-meteo-station.gw2000a-wind-speed',
      //   gust: 'dahab-meteo-station.gw2000a-wind-gust',
      //   dir: 'dahab-meteo-station.gw2000a-wind-direction',
      // },
    },
    sites: {
      kite: [
        ['Lagoon', 'Flat, shallow water, ideal for learning and freestyle. Works best in N–NE wind.'],
        ['Speedy Beach', 'Choppy, gustier and deeper. For confident riders.'],
      ],
      snorkel: [
        ['Lighthouse', 'Easy shore entry right in town, sheltered reef.'],
        ['Eel Garden', 'Sandy slope with garden eels, calm most mornings.'],
        ['Blue Hole (reef top)', 'Stunning reef ring. Busy after 10:00.'],
        ['Three Pools', 'South of town, shallow pools. Good when the north is windy.'],
      ],
      freedive: [
        ['Blue Hole', 'World-class depth training, sheltered from N wind. Go early.'],
        ['Lighthouse', 'Training buoys and lines close to shore.'],
      ],
      scuba: [
        ['The Canyon', 'Swim-through canyon to ~30 m. Mind current in N wind.'],
        ['Bells → Blue Hole', 'Iconic wall drift. Advanced; respect depth limits.'],
        ['Eel Garden', 'Easy dive, great for check-outs.'],
        ['The Islands', 'Coral maze south of town. Best on calm days.'],
      ],
    },
  },
];

const SPORTS = [
  { id: 'kite', name: 'Kitesurf', daylight: true,
    score(h, spot) {
      const w = h.wind, g = h.gust;
      let s = w < 9 ? 0 : w < 12 ? 0.45 : w <= 25 ? 1 : w <= 30 ? 0.55 : 0.1;
      if (g - w > 10) s *= 0.7;
      const rel = shoreRelation(h.dir, spot.shoreFacing);
      if (rel === 'offshore') s *= 0.15;
      else if (rel === 'side-off') s *= 0.6;
      return s;
    },
    why(h, spot) {
      const rel = shoreRelation(h.dir, spot.shoreFacing);
      if (h.wind < 9) return `Too light (${kn(h.wind)})`;
      if (rel === 'offshore') return `Offshore wind — unsafe`;
      if (h.wind > 30) return `Very strong (${kn(h.wind)}, gusts ${kn(h.gust)})`;
      if (h.wind < 12) return `Light, big kite (${kn(h.wind)})`;
      return `${kn(h.wind)} ${compass(h.dir)}, ${rel}`;
    } },
  { id: 'snorkel', name: 'Snorkel', daylight: true,
    score(h) {
      return Math.min(step(h.wind, [[8, 1], [14, 0.7], [20, 0.4]], 0.1),
                      step(h.wave, [[0.3, 1], [0.6, 0.7], [1, 0.4]], 0.1));
    },
    why: calmWhy },
  { id: 'freedive', name: 'Freedive', daylight: true,
    score(h) {
      return Math.min(step(h.wind, [[6, 1], [10, 0.8], [15, 0.5], [20, 0.25]], 0.1),
                      step(h.wave, [[0.25, 1], [0.5, 0.7], [0.8, 0.4]], 0.1));
    },
    why: calmWhy },
  { id: 'scuba', name: 'Scuba', daylight: true,
    score(h) {
      return Math.min(step(h.wind, [[15, 1], [22, 0.7], [28, 0.4]], 0.15),
                      step(h.wave, [[0.6, 1], [1, 0.7], [1.5, 0.4]], 0.1));
    },
    why: calmWhy },
];

function calmWhy(h) {
  const parts = [];
  parts.push(h.wind < 8 ? 'Light wind' : h.wind < 15 ? `Breezy ${kn(h.wind)}` : `Windy ${kn(h.wind)}`);
  parts.push(h.wave == null ? '' : h.wave < 0.3 ? 'flat sea' : h.wave < 0.6 ? `small chop ${m(h.wave)}` : `waves ${m(h.wave)}`);
  return parts.filter(Boolean).join(', ');
}

const RATINGS = [
  [0.8, 'great', 'Great'],
  [0.6, 'good', 'Good'],
  [0.35, 'fair', 'Fair'],
  [0, 'poor', 'Poor'],
];
function rate(s) {
  if (s == null) return { cls: 'none', label: '—' };
  const r = RATINGS.find(([min]) => s >= min);
  return { cls: r[1], label: r[2] };
}
function step(v, table, fallback) {
  if (v == null) return 0.5;
  for (const [max, s] of table) if (v < max) return s;
  return fallback;
}

/* ================= Helpers ================= */

const $ = (s) => document.querySelector(s);
/* Wind units. All wind data is stored in knots; this only changes display. */
const UNITS = { kn: { label: 'kn', factor: 1 }, ms: { label: 'm/s', factor: 0.514444 } };
let unit = (() => { try { return UNITS[localStorage.getItem('seareport:unit')] ? localStorage.getItem('seareport:unit') : 'kn'; } catch { return 'kn'; } })();
function setUnit(u) {
  unit = u;
  try { localStorage.setItem('seareport:unit', u); } catch { /* ignore */ }
}
const U = () => UNITS[unit].label;
// Wind number in the chosen unit, no label. m/s keeps one decimal below 10.
const wv = (knots) => {
  const x = knots * UNITS[unit].factor;
  return unit === 'ms' && x < 10 ? x.toFixed(1) : String(Math.round(x));
};
const kn = (knots) => `${wv(knots)} ${U()}`;
const m = (v) => `${v.toFixed(1)} m`;
const deg = (v) => `${Math.round(v)}°`;
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (d) => DIRS[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
const angDiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 360) % 360); return d > 180 ? 360 - d : d; };
function shoreRelation(from, facing) {
  const d = angDiff(from, facing);
  if (d < 35) return 'onshore';
  if (d < 70) return 'side-on';
  if (d < 110) return 'side-shore';
  if (d < 145) return 'side-off';
  return 'offshore';
}
const hhmm = (t) => t.slice(11, 16);
const hourLabel = (t) => t.slice(11, 13);
const dayName = (date, short = true) =>
  new Date(date + 'T12:00').toLocaleDateString('en', { weekday: short ? 'short' : 'long' });
const dayLabel = (date, today) => date === today ? 'Today' : dayName(date);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function wetsuit(t) {
  if (t >= 29) return ['Rash guard', 'Lycra or 0.5–1 mm top is plenty.'];
  if (t >= 26) return ['3 mm', 'Shorty or 3 mm full suit. Freedivers may prefer 3 mm open-cell.'];
  if (t >= 23) return ['5 mm', '5 mm full suit for long dives; 3 mm is OK for a quick snorkel.'];
  if (t >= 19) return ['7 mm', '7 mm or 5 mm + hood. Gloves optional.'];
  return ['7 mm+', 'Semi-dry or 7 mm with hood, gloves and boots.'];
}

function uvLabel(u) {
  if (u < 3) return 'Low'; if (u < 6) return 'Moderate'; if (u < 8) return 'High'; if (u < 11) return 'Very high'; return 'Extreme';
}

/* ================= Icons ================= */

const I = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="#f5b83d" stroke="#f5b83d"/><path stroke="#f5b83d" d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path fill="#9fb3d1" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  partly: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="4" fill="#f5b83d"/><path fill="#c8d3dc" d="M17.5 20H8a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.6A3.2 3.2 0 0 1 17.5 20z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path fill="#aebbc6" d="M18 19H7.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 2A3.5 3.5 0 0 1 18 19z"/></svg>',
  fog: '<svg viewBox="0 0 24 24" stroke="#aebbc6" stroke-width="2" stroke-linecap="round"><path d="M4 9h16M3 13h18M5 17h14"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path fill="#aebbc6" d="M18 15H7.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 2A3.5 3.5 0 0 1 18 15z"/><path stroke="#4a90e2" stroke-width="2" stroke-linecap="round" d="M9 18l-1 3M13 18l-1 3M17 18l-1 3"/></svg>',
  storm: '<svg viewBox="0 0 24 24"><path fill="#8d9aa6" d="M18 15H7.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.6 2A3.5 3.5 0 0 1 18 15z"/><path fill="#f5b83d" d="M12 14l-3 5h3l-1 4 4-6h-3l1-3z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;color:var(--muted)"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;color:var(--muted)"><path d="M9 6l6 6-6 6"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
  wind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h7"/></svg>',
  water: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>',
  tide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 9c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M12 18v3M10 20l2 1.5 2-1.5" /></svg>',
  weather: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/><path d="M18 20H9a4 4 0 0 1 0-8 5 5 0 0 1 9.6 1.5A3.3 3.3 0 0 1 18 20z"/></svg>',
  // sports
  kite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9c3-5 15-5 18 0l-3 2c-3-3-9-3-12 0z"/><path d="M6 11l6 9 6-9"/></svg>',
  snorkel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="13" height="7" rx="3.5"/><path d="M9.5 9v7"/><path d="M19 3v11a4 4 0 0 1-4 4h-2"/></svg>',
  freedive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4.5" r="2"/><path d="M12 7v8M8 10l4-2 4 2M12 15l-3 6M12 15l3 6"/><path d="M4 3v18M20 3v18" stroke-dasharray="2 3"/></svg>',
  scuba: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="15" rx="4"/><path d="M10 3V1.5h4V3M12 18v3M6 8h2M16 8h2"/></svg>',
};
function arrow(fromDeg, cls = 'arrow') {
  // Arrow points where the wind is blowing TO.
  return `<svg class="${cls}" viewBox="0 0 24 24" style="transform:rotate(${(fromDeg + 180) % 360}deg)"><path fill="currentColor" d="M12 2l6 18-6-4-6 4z"/></svg>`;
}
function wxIcon(code, isDay = 1) {
  if (code === 0) return isDay ? I.sun : I.moon;
  if (code <= 2) return isDay ? I.partly : I.moon;
  if (code === 3) return I.cloud;
  if (code === 45 || code === 48) return I.fog;
  if (code >= 95) return I.storm;
  if (code >= 51) return I.rain;
  return I.cloud;
}
function wxText(code) {
  if (code === 0) return 'Clear'; if (code === 1) return 'Mostly clear'; if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast'; if (code === 45 || code === 48) return 'Fog';
  if (code >= 95) return 'Thunderstorm'; if (code >= 80) return 'Showers'; if (code >= 71) return 'Snow';
  if (code >= 61) return 'Rain'; if (code >= 51) return 'Drizzle'; return '—';
}

/* ================= Data ================= */

const state = { spot: SPOTS[0], data: null, station: null, loading: false, error: null, tideDay: 0, sportDay: 0 };

function cacheKey(spot) { return `seareport:${spot.id}`; }
function readCache(spot) {
  try { return JSON.parse(localStorage.getItem(cacheKey(spot))); } catch { return null; }
}
function writeCache(spot, raw) {
  try { localStorage.setItem(cacheKey(spot), JSON.stringify(raw)); } catch { /* ignore */ }
}

async function fetchRaw(spot) {
  const f = new URL('https://api.open-meteo.com/v1/forecast');
  f.search = new URLSearchParams({
    latitude: spot.lat, longitude: spot.lon, timezone: 'auto', forecast_days: 7,
    wind_speed_unit: 'kn',
    current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,cloud_cover,uv_index,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant',
  });
  const mr = new URL('https://marine-api.open-meteo.com/v1/marine');
  mr.search = new URLSearchParams({
    latitude: spot.lat, longitude: spot.lon, timezone: 'auto', forecast_days: 7, cell_selection: 'sea',
    hourly: 'sea_surface_temperature,wave_height,wave_period,wave_direction,sea_level_height_msl',
  });
  const opts = { signal: AbortSignal.timeout(20000) };
  const [a, b] = await Promise.all([fetch(f, opts), fetch(mr, opts)]);
  if (!a.ok || !b.ok) throw new Error(`Forecast service returned ${a.ok ? b.status : a.status}`);
  return { forecast: await a.json(), marine: await b.json(), fetchedAt: Date.now() };
}

function shape(raw) {
  const F = raw.forecast, M = raw.marine, fh = F.hourly, mh = M.hourly;
  const mIdx = new Map(mh.time.map((t, i) => [t, i]));
  const days = F.daily.time.map((date, i) => ({
    date, code: F.daily.weather_code[i], tmax: F.daily.temperature_2m_max[i], tmin: F.daily.temperature_2m_min[i],
    sunrise: F.daily.sunrise[i], sunset: F.daily.sunset[i], uv: F.daily.uv_index_max[i],
    pp: F.daily.precipitation_probability_max[i], windMax: F.daily.wind_speed_10m_max[i],
    gustMax: F.daily.wind_gusts_10m_max[i], dir: F.daily.wind_direction_10m_dominant[i],
  }));
  const sun = new Map(days.map((d) => [d.date, d]));
  const hours = fh.time.map((t, i) => {
    const j = mIdx.get(t);
    const d = sun.get(t.slice(0, 10));
    return {
      t, date: t.slice(0, 10), i,
      temp: fh.temperature_2m[i], feels: fh.apparent_temperature[i], pp: fh.precipitation_probability[i],
      cloud: fh.cloud_cover[i], uv: fh.uv_index[i], code: fh.weather_code[i], isDay: fh.is_day[i],
      wind: fh.wind_speed_10m[i], gust: fh.wind_gusts_10m[i], dir: fh.wind_direction_10m[i],
      sst: j != null ? mh.sea_surface_temperature[j] : null,
      wave: j != null ? mh.wave_height[j] : null,
      period: j != null ? mh.wave_period[j] : null,
      sea: j != null ? mh.sea_level_height_msl[j] : null,
      daylight: d ? t >= d.sunrise.slice(0, 13) && t <= d.sunset : !!fh.is_day[i],
    };
  });
  // "Now" comes from the device clock in the spot's timezone, so a saved
  // forecast still points at the right hour later in the day.
  const localNow = new Date(Date.now() + (F.utc_offset_seconds || 0) * 1000).toISOString().slice(0, 13);
  let nowIdx = hours.findIndex((h) => h.t.slice(0, 13) === localNow);
  if (nowIdx < 0) nowIdx = localNow > hours[hours.length - 1].t ? hours.length - 1 : 0;
  const todayDate = hours[nowIdx].date;
  // Drop past days so "Today" is always the real today.
  const firstDay = Math.max(0, days.findIndex((x) => x.date === todayDate));
  days.splice(0, firstDay);
  const today = days[0].date;

  // Older data: take "current" values from the forecast hour instead.
  let current = F.current;
  if (Date.now() - raw.fetchedAt > 90 * 60e3) {
    const h = hours[nowIdx];
    current = { ...current, temperature_2m: h.temp, apparent_temperature: h.feels, weather_code: h.code, is_day: h.isDay,
      wind_speed_10m: h.wind, wind_gusts_10m: h.gust, wind_direction_10m: h.dir };
  }

  // Fill missing marine values with nearest neighbour so charts never break.
  for (const k of ['sst', 'wave', 'period', 'sea']) {
    let last = null;
    for (const h of hours) { if (h[k] == null) h[k] = last; else last = h[k]; }
    last = null;
    for (let i = hours.length - 1; i >= 0; i--) { if (hours[i][k] == null) hours[i][k] = last; else last = hours[i][k]; }
  }

  // Sport scores per hour
  for (const h of hours) {
    h.scores = {};
    for (const s of SPORTS) {
      h.scores[s.id] = s.daylight && !h.daylight ? null : s.score(h, state.spot);
    }
  }

  return {
    current, hours, days, nowIdx, today,
    tides: findTides(hours), fetchedAt: raw.fetchedAt,
    tz: F.timezone_abbreviation,
  };
}

/* Tide highs and lows from hourly sea level, refined with a parabola. */
function findTides(hours) {
  const out = [];
  for (let i = 1; i < hours.length - 1; i++) {
    const a = hours[i - 1].sea, b = hours[i].sea, c = hours[i + 1].sea;
    if (a == null || b == null || c == null) continue;
    const isHigh = b > a && b >= c, isLow = b < a && b <= c;
    if (!isHigh && !isLow) continue;
    const denom = a - 2 * b + c;
    const off = denom === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (a - c) / (2 * denom)));
    const h = b - (a - c) * off / 4;
    const base = new Date(hours[i].t + ':00');
    const when = new Date(base.getTime() + off * 3600e3);
    const pad = (n) => String(n).padStart(2, '0');
    const t = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}T${pad(when.getHours())}:${pad(when.getMinutes())}`;
    out.push({ type: isHigh ? 'high' : 'low', t, date: t.slice(0, 10), h, pos: i + off });
  }
  return out;
}

/* Best continuous window (≥2h) for a sport on a given date. */
function bestWindow(d, sportId, date, fromIdx = 0) {
  const hs = d.hours.filter((h) => h.date === date && h.i >= fromIdx);
  let best = null, run = [];
  const flush = () => {
    if (run.length >= 2) {
      const avg = run.reduce((s, h) => s + h.scores[sportId], 0) / run.length;
      if (!best || avg > best.avg + 0.01 || (Math.abs(avg - best.avg) <= 0.01 && run.length > best.len)) {
        best = { avg, len: run.length, start: run[0].t, end: run[run.length - 1].t };
      }
    }
    run = [];
  };
  for (const h of hs) {
    const s = h.scores[sportId];
    if (s != null && s >= 0.6) run.push(h); else flush();
  }
  flush();
  const peak = hs.reduce((mx, h) => (h.scores[sportId] != null && (mx == null || h.scores[sportId] > mx.scores[sportId]) ? h : mx), null);
  return { best, peak };
}

function sportSummary(d, sport, dayOffset = 0) {
  const date = d.days[dayOffset].date;
  const from = dayOffset === 0 ? d.nowIdx : 0;
  let { best, peak } = bestWindow(d, sport.id, date, from);
  let label = dayOffset === 0 ? 'today' : dayName(date);
  // Today is over (e.g. evening) → summarise tomorrow instead.
  if (!peak && dayOffset === 0 && d.days[1]) {
    ({ best, peak } = bestWindow(d, sport.id, d.days[1].date));
    label = 'tomorrow';
  }
  const score = best ? best.avg : peak ? peak.scores[sport.id] : null;
  return { score, best, peak, label, rating: rate(score) };
}

// A build with the forecast baked in (used for the claude.ai artifact,
// which cannot call outside APIs). No network fetching in that mode.
const SNAPSHOT = window.SEA_SNAPSHOT || null;

async function load(force = false) {
  const spot = state.spot;
  if (SNAPSHOT) {
    state.data = shape(SNAPSHOT[spot.id]);
    const hrs = (Date.now() - SNAPSHOT[spot.id].fetchedAt) / 3600e3;
    state.error = hrs > 24 ? `This saved forecast is ${Math.round(hrs / 24)} day(s) old. Ask for a refreshed copy.` : null;
    render();
    return;
  }
  const cached = readCache(spot);
  if (cached && !state.data) {
    try { state.data = shape(cached); render(); } catch { /* ignore bad cache */ }
  }
  const fresh = cached && Date.now() - cached.fetchedAt < 20 * 60e3;
  if (fresh && !force) return;
  state.loading = true; state.error = null; paintChrome();
  try {
    const raw = await fetchRaw(spot);
    writeCache(spot, raw);
    state.data = shape(raw);
  } catch (e) {
    state.error = navigator.onLine === false ? 'You are offline.' : (e.message || 'Could not load forecast.');
  } finally {
    state.loading = false;
    render();
  }
}

/* ================= Live station ================= */

const MS_TO_KN = 1.943844;

async function loadStation() {
  const st = state.spot.station;
  if (!st?.feed || SNAPSHOT) return;
  const get = (key) => fetch(`${st.feed.base}/${key}/data?limit=100`, { signal: AbortSignal.timeout(15000) })
    .then((r) => { if (!r.ok) throw new Error(`Station ${r.status}`); return r.json(); });
  try {
    const [sp, gu, di] = await Promise.all([get(st.feed.speed), get(st.feed.gust), get(st.feed.dir)]);
    if (!sp.length) return;
    const at = (row) => new Date(row.created_at).getTime();
    // Average speed (m/s) of readings between `from` and `to` minutes ago.
    const avg = (from, to) => {
      const xs = sp.filter((r) => { const a = (Date.now() - at(r)) / 60e3; return a >= from && a < to; }).map((r) => +r.value);
      return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
    };
    const recent = avg(0, 15), earlier = avg(45, 75);
    state.station = {
      wind: +sp[0].value * MS_TO_KN,
      gust: gu[0] ? +gu[0].value * MS_TO_KN : null,
      dir: di[0] ? +di[0].value : null,
      at: at(sp[0]),
      trend: recent != null && earlier != null ? (recent - earlier) * MS_TO_KN : null,
    };
  } catch {
    state.station = null;
  }
  render();
}

// Live reading if it is recent enough to trust, else null.
function liveStation() {
  const s = state.station;
  return s && Date.now() - s.at < 30 * 60e3 ? s : null;
}

function stationCard(d) {
  const s = liveStation(), st = state.spot.station;
  if (!s) return '';
  const mins = Math.max(0, Math.round((Date.now() - s.at) / 60e3));
  const trend = s.trend == null ? '' : s.trend > 1.5 ? ' · rising ↑' : s.trend < -1.5 ? ' · dropping ↓' : ' · steady';
  const diff = s.wind - d.hours[d.nowIdx].wind;
  const warn = Math.abs(diff) >= 6
    ? `<div class="warn">Measured wind is ${kn(Math.abs(diff))} ${diff > 0 ? 'stronger' : 'lighter'} than the forecast right now. Trust the station.</div>` : '';
  return `<section><h2>Measured now</h2><div class="card">
    <div class="row"><b class="num" style="font-size:20px">${kn(s.wind)}</b>${s.dir != null ? arrow(s.dir) + ` <span class="muted">${compass(s.dir)}</span>` : ''}
    <span class="spacer"></span><span class="small muted">${mins} min ago</span></div>
    <div class="small muted">${esc(st.name)}${s.gust != null ? ` · gusts ${kn(s.gust)}` : ''}${trend}</div>${warn}</div></section>`;
}

// Short warning for the kite page when the station disagrees with the forecast.
function stationWarning(d) {
  const s = liveStation();
  if (!s) return '';
  const diff = s.wind - d.hours[d.nowIdx].wind;
  return Math.abs(diff) >= 6
    ? `<div class="warn">Right now the ${esc(state.spot.station.name)} measures ${kn(s.wind)}, ${kn(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than forecast. Today's rating may be off.</div>` : '';
}

function linksList(filter = () => true) {
  const links = (state.spot.links || []).filter(([name]) => filter(name));
  if (!links.length) return '';
  return `<section><h2>More detail</h2><div class="list">${links.map(([name, url]) =>
    `<a href="${esc(url)}" target="_blank" rel="noopener"><span class="grow">${esc(name)}</span><span class="muted small">${esc(new URL(url).hostname.replace(/^www\./, ''))}</span>${I.ext}</a>`).join('')}</div></section>`;
}

function unitSwitch() {
  return `<div class="seg" role="group" aria-label="Wind units">${Object.entries(UNITS).map(([k, u]) =>
    `<button data-unit="${k}" aria-pressed="${k === unit}">${u.label}</button>`).join('')}</div>`;
}

/* Kite wind scale: what each wind range means for riding. Knots. */
const KITE_BANDS = [
  [0, 9, 'poor', 'Too light'],
  [9, 12, 'fair', 'Light · big kite or foil'],
  [12, 25, 'great', 'Kiteable'],
  [25, 30, 'fair', 'Strong · small kite'],
  [30, 40, 'poor', 'Too strong'],
];
function kiteScale(windKn) {
  const max = 40, w = Math.min(windKn, max - 0.5);
  const bar = KITE_BANDS.map(([a, b, cls]) => `<i class="r-${cls}" style="flex:${b - a}"></i>`).join('');
  const rows = KITE_BANDS.map(([a, b, cls, label]) => {
    const range = b === max ? `over ${kn(a)}` : a === 0 ? `under ${kn(b)}` : `${wv(a)}–${kn(b)}`;
    const here = windKn >= a && (windKn < b || b === max);
    return `<div class="factor r-${cls}${here ? ' here' : ''}"><span class="dot"></span><span class="k num">${range}</span><span>${label}</span></div>`;
  }).join('');
  return `<section><h2>Wind scale</h2><div class="card">
    <div class="scale">${bar}<b style="left:${w / max * 100}%" title="${kn(windKn)}"></b></div>
    <div class="factors" style="margin-top:12px">${rows}</div>
    <p class="small muted" style="margin:10px 0 0">Gusts more than ${kn(10)} above the wind lower the rating, and offshore wind always rates Poor. The marker shows the forecast wind above (${kn(windKn)}).</p>
  </div></section>`;
}

/* ================= Charts ================= */

function sparkline(values, { color = 'var(--accent)', fill = true, marker = null } = {}) {
  const w = 120, h = 36, vs = values.filter((v) => v != null);
  if (!vs.length) return '';
  const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
  const pts = values.map((v, i) => [i / (values.length - 1) * w, h - 3 - ((v ?? min) - min) / span * (h - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const mk = marker != null ? `<circle cx="${pts[marker][0]}" cy="${pts[marker][1]}" r="3" fill="${color}"/>` : '';
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    ${fill ? `<path d="${d}L${w},${h}L0,${h}Z" fill="${color}" opacity=".12"/>` : ''}
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>${mk}</svg>`;
}

/* Smooth area chart; xs are fractional indices into `values`. */
function areaChart(values, { height = 150, color = 'var(--sea)', fillColor = 'var(--sea-fill)', unit = '', marks = [], now = null, xLabels = [], pad = 0.1, minSpan = 0 } = {}) {
  const W = 340, H = height, top = 22, bottom = 22;
  const vs = values.filter((v) => v != null);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (max - min < minSpan) { const mid = (max + min) / 2; min = mid - minSpan / 2; max = mid + minSpan / 2; }
  const span0 = max - min || 1; min -= span0 * pad; max += span0 * pad;
  const span = max - min;
  const x = (i) => i / (values.length - 1) * W;
  const y = (v) => top + (1 - (v - min) / span) * (H - top - bottom);
  const pts = values.map((v, i) => [x(i), y(v ?? min)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  // Catmull-Rom → cubic Bézier for a smooth curve without per-point "steps".
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p2 = pts[i], p3 = pts[i + 1] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const area = `${d}L${W},${H - bottom}L0,${H - bottom}Z`;
  const nowEl = now != null ? `<line x1="${x(now)}" x2="${x(now)}" y1="${top - 8}" y2="${H - bottom}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="3 3"/>
      <text x="${x(now)}" y="${top - 11}" text-anchor="middle" class="lbl">Now</text>` : '';
  const markEls = marks.map((mk) => {
    const cx = x(mk.pos), cy = y(mk.v), above = mk.type !== 'low';
    return `<circle cx="${cx}" cy="${cy}" r="4" fill="var(--surface)" stroke="${color}" stroke-width="2"/>
      <text x="${Math.min(W - 18, Math.max(18, cx))}" y="${above ? cy - 9 : cy + 17}" text-anchor="middle" class="lbl">${esc(mk.label)}</text>`;
  }).join('');
  const xl = xLabels.map(([i, t]) => `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${t}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    <path d="${area}" fill="${fillColor}"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
    ${nowEl}${markEls}${xl}</svg>`;
}

function hourStrip(hours, d, cell) {
  let html = '', prev = null;
  for (const h of hours) {
    const newDay = prev && h.date !== prev;
    if (newDay) html += '<div class="day-sep"></div>';
    prev = h.date;
    const cls = ['hcol', h.i === d.nowIdx ? 'now' : '', !h.daylight ? 'night' : ''].join(' ');
    const label = h.i === d.nowIdx ? 'Now' : newDay ? `<b>${dayName(h.date)}</b>` : hourLabel(h.t);
    html += `<div class="${cls}"><span class="t">${label}</span>${cell(h)}</div>`;
  }
  return `<div class="strip">${html}</div>`;
}

function windColor(w) {
  if (w < 9) return 'var(--gust)';
  if (w < 12) return 'var(--fair)';
  if (w <= 25) return 'var(--great)';
  if (w <= 30) return 'var(--fair)';
  return 'var(--poor)';
}

/* ================= Views ================= */

function viewHome(d) {
  const c = d.current, now = d.hours[d.nowIdx], spot = state.spot, live = liveStation();
  const nextTide = d.tides.find((t) => t.pos > d.nowIdx);
  const rising = nextTide ? nextTide.type === 'high' : null;
  const sports = SPORTS.map((s) => {
    const sum = sportSummary(d, s);
    const ref = sum.best ? d.hours.find((h) => h.t === sum.best.start) : sum.peak;
    const when = sum.best
      ? `<b>${hhmm(sum.best.start)}–${String(+hourLabel(sum.best.end) + 1).padStart(2, '0')}:00</b> ${sum.label}`
      : sum.score >= 0.6 ? `<b>Around ${hhmm(sum.peak.t)}</b> ${sum.label}` : sum.peak ? `No good window ${sum.label}` : 'No daylight data';
    return `<a href="#${s.id}" class="sport r-${sum.rating.cls}">
      <div class="row"><span class="icon">${I[s.id]}</span><span class="spacer"></span><span class="badge">${sum.rating.label}</span></div>
      <div class="name">${s.name}</div>
      <div class="why">${ref ? esc(s.why(ref, spot)) : ''}</div>
      <div class="best">${when}</div>
    </a>`;
  }).join('');

  const next24 = d.hours.slice(d.nowIdx, d.nowIdx + 24);
  return `
    <section style="margin-top:8px">
      <div class="now">
        <a href="#weather"><div class="label">Air</div><div class="value num">${Math.round(c.temperature_2m)}<small>°C</small></div><div class="sub">${wxText(c.weather_code)}</div></a>
        <a href="#wind"><div class="label">Wind</div><div class="value num">${wv(live ? live.wind : c.wind_speed_10m)}<small>${U()}</small></div><div class="sub">${arrow(live?.dir ?? c.wind_direction_10m)} ${compass(live?.dir ?? c.wind_direction_10m)}${live ? ' · live' : ''}</div></a>
        <a href="#water"><div class="label">Water</div><div class="value num">${now.sst != null ? now.sst.toFixed(0) : '–'}<small>°C</small></div><div class="sub">${wetsuit(now.sst ?? 25)[0]} suit</div></a>
        <a href="#tides"><div class="label">Tide</div><div class="value">${rising == null ? '–' : rising ? '↑' : '↓'}<small>${rising ? 'rising' : 'falling'}</small></div><div class="sub">${nextTide ? `${nextTide.type === 'high' ? 'High' : 'Low'} ${hhmm(nextTide.t)}` : ''}</div></a>
      </div>
    </section>

    <section>
      <h2>Activities</h2>
      <div class="sports">${sports}</div>
    </section>

    <section>
      <h2>Next 24 hours</h2>
      <div class="tiles">
        ${tile('#wind', 'Wind', I.wind, `${wv(Math.min(...next24.map((h) => h.wind)))}–${kn(Math.max(...next24.map((h) => h.wind)))}`, sparkline(next24.map((h) => h.wind), { color: 'var(--wind)', marker: 0 }))}
        ${tile('#water', 'Waves', I.water, `${Math.max(...next24.map((h) => h.wave ?? 0)).toFixed(1)} m max`, sparkline(next24.map((h) => h.wave), { color: 'var(--sea)', marker: 0 }))}
        ${tile('#tides', 'Tides', I.tide, `${(Math.max(...next24.map((h) => h.sea)) - Math.min(...next24.map((h) => h.sea))).toFixed(1)} m range`, sparkline(next24.map((h) => h.sea), { color: 'var(--sea)', marker: 0 }))}
        ${tile('#weather', 'Air', I.weather, `${Math.round(Math.min(...next24.map((h) => h.temp)))}–${Math.round(Math.max(...next24.map((h) => h.temp)))}°C`, sparkline(next24.map((h) => h.temp), { color: 'var(--warm)', marker: 0 }))}
      </div>
    </section>
    <p class="note">Ratings are a planning aid from model forecasts, not a safety guarantee. Check with local centres before you go.</p>`;
}

function tile(href, label, icon, big, spark) {
  return `<a href="${href}" class="tile"><div class="head"><span>${label}</span>${I.chev}</div><div class="big num">${big}</div>${spark}</a>`;
}

function viewWind(d) {
  const c = d.current, spot = state.spot, rel = shoreRelation(c.wind_direction_10m, spot.shoreFacing);
  const hrs = d.hours.slice(d.nowIdx, d.nowIdx + 48);
  const maxW = Math.max(30, ...hrs.map((h) => h.gust));
  const strip = hourStrip(hrs, d, (h) => `
      <span class="v num">${wv(h.wind)}</span>
      <div class="bar"><i style="height:${h.wind / maxW * 100}%;background:${windColor(h.wind)}"></i><span class="gust" style="bottom:${h.gust / maxW * 100}%"></span></div>
      <span class="t num">G${wv(h.gust)}</span>
      ${arrow(h.dir)}`);
  const days = d.days.map((x) => `
      <div><span class="day">${dayLabel(x.date, d.today)}</span>${arrow(x.dir)}<span class="muted small" style="width:34px">${compass(x.dir)}</span>
      <span class="grow num"><b>${wv(x.windMax)}</b> ${U()} <span class="muted">· G${wv(x.gustMax)}</span></span>
      <span class="badge r-${rate(SPORTS[0].score({ wind: x.windMax, gust: x.gustMax, dir: x.dir }, spot)).cls}">${rate(SPORTS[0].score({ wind: x.windMax, gust: x.gustMax, dir: x.dir }, spot)).label}</span></div>`).join('');
  return `
    <section style="margin-top:8px"><div class="card hero">
      ${compassDial(c.wind_direction_10m, spot.shoreFacing)}
      <div style="flex:1;min-width:0">
        <div class="row" style="align-items:flex-start"><div class="big num">${wv(c.wind_speed_10m)}<small>${U()}</small></div><span class="spacer"></span>${unitSwitch()}</div>
        <div class="meta">Gusts <b>${kn(c.wind_gusts_10m)}</b></div>
        <div class="meta">From <b>${compass(c.wind_direction_10m)}</b> (${deg(c.wind_direction_10m)}) · <b>${rel}</b></div>
      </div>
    </div></section>
    ${stationCard(d)}
    <section><h2>Next 48 hours</h2><div class="card" style="padding:10px 16px">${strip}
      <div class="legend"><span class="r-good" style="--rc:var(--great)">${wv(12)}–${kn(25)} kite range</span><span style="--rc:var(--fair)">marginal</span><span style="--rc:var(--poor)">&gt;${kn(30)}</span><span>Line and G = gusts</span></div></div></section>
    <section><h2>7-day max wind · kite rating</h2><div class="list">${days}</div></section>
    <p class="note">Arrows point where the wind blows to. In ${esc(spot.name)} the beach faces ~${compass(spot.shoreFacing)}; northerly winds are side-shore and the classic kite setup. Offshore (westerly) wind is dangerous for kiting.</p>
    ${linksList()}`;
}

function compassDial(fromDeg, facing) {
  const r = 40, ticks = ['N', 'E', 'S', 'W'].map((l, i) => {
    const a = i * 90 * Math.PI / 180;
    return `<text x="${48 + Math.sin(a) * (r - 9)}" y="${48 - Math.cos(a) * (r - 9) + 4}" text-anchor="middle" style="font-size:10px;font-weight:700;fill:var(--muted)">${l}</text>`;
  }).join('');
  const sea = facing - 50, seaEnd = facing + 50;
  const p = (a, rr) => [48 + Math.sin(a * Math.PI / 180) * rr, 48 - Math.cos(a * Math.PI / 180) * rr];
  const [sx, sy] = p(sea, r), [ex, ey] = p(seaEnd, r);
  return `<svg class="compass" viewBox="0 0 96 96" aria-label="Wind from ${compass(fromDeg)}">
    <circle cx="48" cy="48" r="${r}" fill="var(--surface-2)"/>
    <path d="M48,48 L${sx},${sy} A${r},${r} 0 0 1 ${ex},${ey} Z" fill="var(--sea-fill)"/>
    ${ticks}
    <g transform="rotate(${(fromDeg + 180) % 360} 48 48)"><path d="M48 16 L56 40 L48 35 L40 40 Z" fill="var(--wind)"/><path d="M48 35 V76" stroke="var(--wind)" stroke-width="3" stroke-linecap="round"/></g>
  </svg>`;
}

function viewWater(d) {
  const now = d.hours[d.nowIdx];
  const [suit, suitNote] = wetsuit(now.sst ?? 25);
  const daily = d.days.map((x) => {
    const hs = d.hours.filter((h) => h.date === x.date);
    const sst = hs.reduce((s, h) => s + (h.sst ?? 0), 0) / hs.length;
    const wmax = Math.max(...hs.map((h) => h.wave ?? 0));
    return { date: x.date, sst, wmax };
  });
  const hrs = d.hours.slice(d.nowIdx, d.nowIdx + 48);
  const maxWave = Math.max(1, ...hrs.map((h) => h.wave ?? 0));
  const strip = hourStrip(hrs, d, (h) => `
      <span class="v num">${(h.wave ?? 0).toFixed(1)}</span>
      <div class="bar"><i style="height:${(h.wave ?? 0) / maxWave * 100}%;background:var(--sea)"></i></div>
      <span class="t num">${h.period ? h.period.toFixed(0) + 's' : ''}</span>`);
  const sstVals = d.hours.map((h) => h.sst);
  const xLabels = d.days.map((x, i) => [i * 24 + 12, dayName(x.date).slice(0, 2)]);
  return `
    <section style="margin-top:8px"><div class="card hero">
      <div><div class="big num">${now.sst?.toFixed(1) ?? '–'}<small>°C</small></div><div class="meta">Sea surface temperature</div></div>
    </div></section>
    <section><h2>What to wear</h2><div class="card wetsuit">
      <div class="mm">${suit}</div><div class="small">${suitNote}</div>
    </div></section>
    <section><h2>Water temp · 7 days</h2><div class="card">
      ${areaChart(sstVals, { color: 'var(--warm)', fillColor: 'color-mix(in srgb, var(--warm) 14%, transparent)', now: d.nowIdx, xLabels, pad: 0, minSpan: 3, marks: [] })}
      <div class="row small muted" style="justify-content:space-between"><span>Min ${Math.min(...daily.map((x) => x.sst)).toFixed(1)}°</span><span>Max ${Math.max(...daily.map((x) => x.sst)).toFixed(1)}°</span></div>
    </div></section>
    <section><h2>Waves · next 48 h (height m / period)</h2><div class="card" style="padding:10px 16px">${strip}</div></section>
    <section><h2>Daily</h2><div class="list">${daily.map((x) => `
      <div><span class="day">${dayLabel(x.date, d.today)}</span><span class="grow num">${x.sst.toFixed(1)}°C</span><span class="muted num">waves ≤ ${x.wmax.toFixed(1)} m</span></div>`).join('')}</div></section>
    <p class="note">Wave height under 0.3 m feels flat for snorkelling. Visibility in Dahab is usually 20–30 m but drops after strong wind days.</p>`;
}

function viewTides(d) {
  const day = d.days[state.tideDay];
  const start = d.hours.findIndex((h) => h.date === day.date);
  const hs = d.hours.slice(start, start + 25);
  const vals = hs.map((h) => h.sea);
  const marks = d.tides.filter((t) => t.pos >= start && t.pos <= start + 24)
    .map((t) => ({ pos: t.pos - start, v: t.h, type: t.type, label: hhmm(t.t) }));
  const nowPos = d.nowIdx >= start && d.nowIdx <= start + 24 ? d.nowIdx - start : null;
  const xLabels = [[0, '00'], [6, '06'], [12, '12'], [18, '18'], [24, '24']];
  const chips = d.days.map((x, i) => `<button class="chip" data-tide="${i}" aria-pressed="${i === state.tideDay}">${dayLabel(x.date, d.today)}</button>`).join('');
  const list = d.tides.filter((t) => t.date === day.date).map((t) => `
    <div><span style="font-size:20px;width:24px">${t.type === 'high' ? '▲' : '▼'}</span><span class="grow"><b>${t.type === 'high' ? 'High' : 'Low'} tide</b></span><span class="num"><b>${hhmm(t.t)}</b></span><span class="muted num" style="width:64px;text-align:right">${t.h >= 0 ? '+' : ''}${t.h.toFixed(2)} m</span></div>`).join('');
  const next = d.tides.find((t) => t.pos > d.nowIdx);
  const cur = d.hours[d.nowIdx].sea;
  return `
    <section style="margin-top:8px"><div class="card hero">
      <div><div class="big">${next?.type === 'high' ? 'Rising' : 'Falling'}</div>
      <div class="meta">Now <b class="num">${cur >= 0 ? '+' : ''}${cur.toFixed(2)} m</b> · next ${next?.type} at <b>${next ? hhmm(next.t) : '–'}</b>${next && next.date !== d.today ? ` ${dayName(next.date)}` : ''}</div></div>
    </div></section>
    <section><div class="chips">${chips}</div>
      <div class="card">${areaChart(vals, { marks, now: nowPos, xLabels, height: 170, pad: 0.3 })}</div></section>
    <section><h2>${dayLabel(day.date, d.today)} · ${dayName(day.date, false)}</h2><div class="list">${list || '<div class="muted">No turning points found</div>'}</div></section>
    <section><h2>Sun</h2><div class="list">
      <div><span class="grow">Sunrise</span><b class="num">${hhmm(day.sunrise)}</b></div>
      <div><span class="grow">Sunset</span><b class="num">${hhmm(day.sunset)}</b></div></div></section>
    <p class="note">Red Sea tides are small (usually under 1 m), but low tide matters for shore entries over reef flats, e.g. at the Lighthouse and Lagoon. Heights are model estimates relative to mean sea level.</p>
    ${linksList((n) => n.startsWith('Tide'))}`;
}

function viewWeather(d) {
  const c = d.current, today = d.days[0];
  const hrs = d.hours.slice(d.nowIdx, d.nowIdx + 36);
  const strip = hourStrip(hrs, d, (h) => `${wxIcon(h.code, h.isDay)}<span class="v num">${Math.round(h.temp)}°</span><span class="t num">${h.pp ? h.pp + '%' : ''}</span>`);
  const lo = Math.min(...d.days.map((x) => x.tmin)), hi = Math.max(...d.days.map((x) => x.tmax)), span = hi - lo || 1;
  const days = d.days.map((x) => `
      <div><span class="day">${dayLabel(x.date, d.today)}</span>${wxIcon(x.code)}<span class="muted num" style="width:30px;text-align:right">${Math.round(x.tmin)}°</span>
      <span class="range"><i style="left:${(x.tmin - lo) / span * 100}%;right:${(hi - x.tmax) / span * 100}%"></i></span>
      <span class="num" style="width:30px"><b>${Math.round(x.tmax)}°</b></span></div>`).join('');
  const uvNow = d.hours[d.nowIdx].uv ?? 0;
  return `
    <section style="margin-top:8px"><div class="card hero">
      <div style="width:64px;height:64px">${wxIcon(c.weather_code, c.is_day)}</div>
      <div><div class="big num">${Math.round(c.temperature_2m)}<small>°C</small></div>
      <div class="meta">${wxText(c.weather_code)} · feels <b>${Math.round(c.apparent_temperature)}°</b></div>
      <div class="meta">H ${Math.round(today.tmax)}° · L ${Math.round(today.tmin)}°</div></div>
    </div></section>
    <section><h2>Hourly</h2><div class="card" style="padding:10px 16px">${strip}</div></section>
    <section><h2>7 days</h2><div class="list">${days}</div></section>
    <section><h2>Today</h2><div class="tiles">
      <div class="tile"><div class="head">UV index</div><div class="big">${Math.round(today.uv)} <span class="small muted">${uvLabel(today.uv)}</span></div><div class="small muted">Now ${Math.round(uvNow)}. Reef-safe sunscreen.</div></div>
      <div class="tile"><div class="head">Rain chance</div><div class="big">${today.pp ?? 0}%</div><div class="small muted">Max today</div></div>
      <div class="tile"><div class="head">Sunrise</div><div class="big num">${hhmm(today.sunrise)}</div></div>
      <div class="tile"><div class="head">Sunset</div><div class="big num">${hhmm(today.sunset)}</div></div>
    </div></section>`;
}

function viewSport(d, id) {
  const sport = SPORTS.find((s) => s.id === id);
  if (!sport) return viewHome(d);
  const spot = state.spot;
  const sum = sportSummary(d, sport);
  const ref = sum.best ? d.hours.find((h) => h.t === sum.best.start) : sum.peak ?? d.hours[d.nowIdx];
  const [suit] = wetsuit(ref.sst ?? 25);

  const rc = (v, good, ok) => (v <= good ? 'great' : v <= ok ? 'fair' : 'poor');
  const factors = id === 'kite'
    ? [
        ['Wind', `${kn(ref.wind)} from ${compass(ref.dir)}`, ref.wind >= 12 && ref.wind <= 25 ? 'great' : ref.wind >= 9 && ref.wind <= 30 ? 'fair' : 'poor'],
        ['Gusts', `${kn(ref.gust)} (+${wv(ref.gust - ref.wind)})`, rc(ref.gust - ref.wind, 6, 10)],
        ['Direction', shoreRelation(ref.dir, spot.shoreFacing), { onshore: 'fair', 'side-on': 'great', 'side-shore': 'great', 'side-off': 'fair', offshore: 'poor' }[shoreRelation(ref.dir, spot.shoreFacing)]],
        ['Water', `${ref.sst?.toFixed(0)}°C · ${suit}`, 'good'],
      ]
    : [
        ['Wind', kn(ref.wind), rc(ref.wind, id === 'scuba' ? 15 : 8, id === 'scuba' ? 22 : 15)],
        ['Waves', `${m(ref.wave ?? 0)} · ${ref.period?.toFixed(0) ?? '–'} s`, rc(ref.wave ?? 0, id === 'scuba' ? 0.6 : 0.3, id === 'scuba' ? 1 : 0.6)],
        ['Water', `${ref.sst?.toFixed(1)}°C · ${suit}`, 'good'],
        ['Weather', `${wxText(ref.code)} · UV ${Math.round(ref.uv ?? 0)}`, ref.code >= 61 ? 'fair' : 'great'],
      ];

  const timeline = d.days.map((x) => {
    const cells = d.hours.filter((h) => h.date === x.date).map((h) => {
      const s = h.scores[id];
      return `<i class="r-${rate(s).cls}${h.i < d.nowIdx ? ' past' : ''}" title="${hhmm(h.t)}"></i>`;
    }).join('');
    return `<span>${dayLabel(x.date, d.today)}</span><div class="cells">${cells}</div>`;
  }).join('');

  const windows = d.days.map((x, i) => {
    const s = sportSummary(d, sport, i);
    const txt = s.best ? `${hhmm(s.best.start)}–${String(+hourLabel(s.best.end) + 1).padStart(2, '0')}:00` : s.score >= 0.6 ? `Around ${hhmm(s.peak.t)}` : '—';
    return `<div><span class="day">${dayLabel(x.date, d.today)}</span><span class="grow num">${txt}</span><span class="badge r-${s.rating.cls}">${s.rating.label}</span></div>`;
  }).join('');

  const sites = (spot.sites[id] || []).map(([n, t]) => `<div class="site"><b>${esc(n)}</b><span>${esc(t)}</span></div>`).join('');

  return `
    ${id === 'kite' ? stationWarning(d) : ''}
    <section style="margin-top:8px"><div class="card hero r-${sum.rating.cls}">
      <span style="width:56px;height:56px;color:var(--rc);flex:none">${I[id]}</span>
      <div><div class="big" style="font-size:36px;color:var(--rc)">${sum.rating.label}</div>
      <div class="meta">${esc(sport.name)} ${sum.label} · ${sum.best ? `best <b>${hhmm(sum.best.start)}–${String(+hourLabel(sum.best.end) + 1).padStart(2, '0')}:00</b>` : sum.score >= 0.6 ? `best <b>around ${hhmm(sum.peak.t)}</b>` : 'no good window'}</div></div>
    </div></section>
    <section><h2>Conditions ${sum.best ? 'in best window' : 'at peak'}</h2><div class="card factors">
      ${factors.map(([k, v, r]) => `<div class="factor r-${r}"><span class="dot"></span><span class="k">${k}</span><span>${esc(v)}</span></div>`).join('')}
    </div></section>
    ${id === 'kite' ? kiteScale(ref.wind) : ''}
    <section><h2>Hour by hour</h2><div class="card">
      <div class="timeline">${timeline}<span></span><div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div></div>
      <div class="legend"><span class="r-great">Great</span><span class="r-good">Good</span><span class="r-fair">Fair</span><span class="r-poor">Poor</span>${sport.daylight ? '<span class="r-none">Dark</span>' : ''}</div>
    </div></section>
    <section><h2>Best windows</h2><div class="list">${windows}</div></section>
    ${sites ? `<section><h2>Where in ${esc(spot.name)}</h2><div class="list">${sites}</div></section>` : ''}
    <p class="note">${esc(ratingNote(id))}</p>`;
}

function ratingNote(id) {
  return {
    kite: `Rating uses wind ${wv(12)}–${kn(25)} as ideal, penalises gusty (more than ${kn(10)} spread) and offshore wind.`,
    snorkel: `Rating favours wind under ${kn(8)} and waves under 0.3 m. Daylight hours only.`,
    freedive: `Strictest calm-water rating: wind under ${kn(6)}, waves under 0.25 m. Never dive alone.`,
    scuba: 'Tolerates more wind and chop than snorkelling; entries get hard above ~1 m waves.',
  }[id];
}

/* ================= Router / render ================= */

// Plain #name routes (#wind, #kite …) — artifact links only keep a bare #name.
function route() {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'sport') return { name: 'sport', arg: b };
  if (SPORTS.some((s) => s.id === a)) return { name: 'sport', arg: a };
  return { name: !a || a === 'today' ? '' : a, arg: b };
}

function paintChrome() {
  const r = route();
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.route === r.name || (r.name === 'sport' && a.dataset.route === '');
    a.toggleAttribute('aria-current', on);
    if (on) a.setAttribute('aria-current', 'page');
  });
  $('#back').hidden = r.name !== 'sport';
  $('#refresh').classList.toggle('spin', state.loading);
  $('#refresh').hidden = !!SNAPSHOT;
  const up = $('#updated');
  if (state.data) {
    const mins = Math.round((Date.now() - state.data.fetchedAt) / 60e3);
    const age = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
    up.textContent = SNAPSHOT ? `Forecast saved ${age}` : `${state.spot.country} · updated ${age}`;
    up.classList.toggle('stale', mins > 180);
  } else {
    up.textContent = state.loading ? 'Loading forecast…' : state.spot.country;
  }
}

let lastRoute = '';
function render() {
  paintChrome();
  const r = route(), d = state.data, view = $('#view');
  let html = '';
  if (!d) {
    html = state.error ? '' : '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  } else {
    html = r.name === 'wind' ? viewWind(d)
      : r.name === 'water' ? viewWater(d)
      : r.name === 'tides' ? viewTides(d)
      : r.name === 'weather' ? viewWeather(d)
      : r.name === 'sport' ? viewSport(d, r.arg)
      : viewHome(d);
  }
  if (state.error) html = `<div class="err">${esc(state.error)} ${d && !SNAPSHOT ? 'Showing the last saved forecast.' : ''} ${SNAPSHOT ? '' : '<button class="chip" id="retry" style="margin-left:6px">Retry</button>'}</div>` + html;
  view.innerHTML = html;
  const key = location.hash;
  if (key !== lastRoute) { window.scrollTo(0, 0); lastRoute = key; }
}

function init() {
  // Icons into chrome
  $('#refresh').innerHTML = I.refresh;
  $('#back').innerHTML = I.back;
  const icons = { '': I.today, wind: I.wind, water: I.water, tides: I.tide, weather: I.weather };
  document.querySelectorAll('.tabbar a').forEach((a) => a.insertAdjacentHTML('afterbegin', icons[a.dataset.route]));

  const sel = $('#spotSelect');
  sel.innerHTML = SPOTS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  sel.addEventListener('change', () => {
    state.spot = SPOTS.find((s) => s.id === sel.value);
    $('#spotName').textContent = state.spot.name;
    state.data = null; state.station = null; render(); load(); loadStation();
  });

  $('#refresh').addEventListener('click', () => { load(true); loadStation(); });
  $('#back').addEventListener('click', () => (history.length > 1 ? history.back() : (location.hash = '#today')));
  $('#view').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-tide]');
    if (chip) { state.tideDay = +chip.dataset.tide; render(); }
    const u = e.target.closest('[data-unit]');
    if (u) { setUnit(u.dataset.unit); render(); }
    if (e.target.closest('#retry')) load(true);
  });
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { load(); loadStation(); } });
  window.addEventListener('online', () => load(true));

  render();
  load();
  loadStation();

  // Offline support (skipped in the artifact build, where it isn't allowed).
  if (!SNAPSHOT && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* app still works online */ });
  }
}

init();
