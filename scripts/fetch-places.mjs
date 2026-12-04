// Downloads places in Greater Cairo from OpenStreetMap (Overpass API, free),
// maps them to our 4 categories, removes duplicates and writes app/data/places.json.
// Needs Node 20+ and no npm packages. Run: node scripts/fetch-places.mjs

import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

// Greater Cairo: 6th of October / Zayed in the west to Madinaty / Shorouk in
// the east, Helwan in the south to Obour in the north.
const BBOX = { south: 29.82, west: 30.8, north: 30.25, east: 31.78 };
const TILE_LAT = 0.07;
const TILE_LNG = 0.14;

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const AREAS = JSON.parse(readFileSync(new URL('../app/data/areas.json', import.meta.url)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function query(s, w, n, e) {
  const b = `${s},${w},${n},${e}`;
  return `[out:json][timeout:180];
(
  nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|ice_cream|bar|cinema|theatre)$"](${b});
  nwr["leisure"~"^(park|garden|bowling_alley|escape_game|amusement_arcade)$"](${b});
  nwr["shop"="mall"](${b});
  nwr["tourism"~"^(museum|attraction|viewpoint|gallery)$"](${b});
  nwr["historic"](${b});
);
out center tags;`;
}

async function fetchTile(q, label) {
  let attempt = 0;
  while (attempt < 8) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    attempt++;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'netqabel-fein-importer/1.0',
        },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(240_000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.remark && /runtime error|timed out/i.test(json.remark)) {
          throw new Error('overpass remark: ' + json.remark);
        }
        return json.elements || [];
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      const wait = Math.min(60_000, 5_000 * attempt);
      console.log(`  ${label}: attempt ${attempt} failed (${err.message}), retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
  throw new Error(`${label}: gave up after ${attempt} attempts`);
}

// ---------- mapping OSM tags to our categories ----------

const FOOD = new Set(['restaurant', 'fast_food', 'food_court', 'bar']);
const CAFE = new Set(['cafe', 'ice_cream']);
const FUN_AMENITY = new Set(['cinema', 'theatre']);
const FUN_LEISURE = new Set(['park', 'garden', 'bowling_alley', 'escape_game', 'amusement_arcade']);
const TOUR = new Set(['museum', 'attraction', 'viewpoint', 'gallery']);
// historic=* values that are not somewhere you would meet friends.
const HISTORIC_SKIP = new Set([
  'boundary_stone', 'milestone', 'wayside_cross', 'wayside_shrine', 'railway_car',
  'aircraft', 'tank', 'cannon', 'vehicle', 'district', 'stone', 'tree_shrine',
]);

function classify(t) {
  if (FOOD.has(t.amenity)) return ['food', t.amenity];
  if (CAFE.has(t.amenity)) return ['cafe', t.amenity];
  if (FUN_AMENITY.has(t.amenity)) return ['fun', t.amenity];
  if (t.shop === 'mall') return ['fun', 'mall'];
  if (FUN_LEISURE.has(t.leisure)) return ['fun', t.leisure];
  if (TOUR.has(t.tourism)) return ['tour', t.tourism];
  if (t.historic && !HISTORIC_SKIP.has(t.historic)) return ['tour', 'historic'];
  return null;
}

const ARABIC = /[؀-ۿ]/;

function names(t) {
  const name = (t.name || '').trim();
  let en = (t['name:en'] || '').trim();
  let ar = (t['name:ar'] || '').trim();
  if (!ar && ARABIC.test(name)) ar = name;
  if (!en && name && !ARABIC.test(name)) en = name;
  const display = en || name || ar;
  return { display, en, ar, raw: name };
}

// Lowercase, strip accents and Arabic diacritics, unify Arabic letter forms,
// drop punctuation and spaces. "Café Riche" and "cafe riche" become equal.
function normalize(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function distM(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function nearestArea(p) {
  let best = 0;
  let bestD = Infinity;
  AREAS.forEach((a, i) => {
    const d = distM(p, a);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

function cleanUrl(u) {
  if (!u) return '';
  u = u.split(';')[0].trim();
  if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}

function richness(p) {
  return ['en', 'ar', 'cuisine', 'opening_hours', 'website', 'phone'].filter((k) => p[k]).length;
}

// ---------- main ----------

async function main() {
  const tiles = [];
  for (let s = BBOX.south; s < BBOX.north - 1e-9; s += TILE_LAT) {
    for (let w = BBOX.west; w < BBOX.east - 1e-9; w += TILE_LNG) {
      tiles.push([
        +s.toFixed(4), +w.toFixed(4),
        +Math.min(s + TILE_LAT, BBOX.north).toFixed(4),
        +Math.min(w + TILE_LNG, BBOX.east).toFixed(4),
      ]);
    }
  }
  console.log(`Fetching ${tiles.length} tiles from OpenStreetMap…`);

  const seen = new Map(); // osm id -> place
  let rawCount = 0;
  let skippedNoName = 0;
  let skippedPrivate = 0;

  for (let i = 0; i < tiles.length; i++) {
    const [s, w, n, e] = tiles[i];
    const label = `tile ${i + 1}/${tiles.length}`;
    const elements = await fetchTile(query(s, w, n, e), label);
    rawCount += elements.length;
    for (const el of elements) {
      const id = `${el.type}/${el.id}`;
      if (seen.has(id)) continue;
      const t = el.tags || {};
      const cls = classify(t);
      if (!cls) continue;
      if (['private', 'no'].includes(t.access)) { skippedPrivate++; continue; }
      const nm = names(t);
      if (!nm.display) { skippedNoName++; continue; }
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (lat == null || lng == null) continue;
      seen.set(id, {
        id,
        name: nm.display,
        en: nm.en,
        ar: nm.ar,
        raw: nm.raw,
        category: cls[0],
        kind: cls[1],
        lat: +lat.toFixed(6),
        lng: +lng.toFixed(6),
        cuisine: (t.cuisine || '').replace(/_/g, ' '),
        opening_hours: t.opening_hours || '',
        website: cleanUrl(t.website || t['contact:website']),
        phone: t.phone || t['contact:phone'] || t['contact:mobile'] || '',
      });
    }
    console.log(`  ${label}: ${elements.length} raw, ${seen.size} kept so far`);
    await sleep(1500);
  }

  // De-duplicate: same normalized name (any of display/en/ar) within 50 m.
  const places = [...seen.values()];
  places.sort((a, b) => richness(b) - richness(a));
  const grid = new Map(); // cell -> kept places
  const cell = (lat, lng) => `${Math.floor(lat / 0.001)}:${Math.floor(lng / 0.001)}`;
  const kept = [];
  let dupes = 0;
  for (const p of places) {
    const keys = new Set([p.name, p.en, p.ar, p.raw].map(normalize).filter(Boolean));
    const ci = Math.floor(p.lat / 0.001);
    const cj = Math.floor(p.lng / 0.001);
    let match = null;
    for (let di = -1; di <= 1 && !match; di++) {
      for (let dj = -1; dj <= 1 && !match; dj++) {
        for (const q of grid.get(`${ci + di}:${cj + dj}`) || []) {
          if (distM(p, q) < 50 && [...keys].some((k) => q.keys.has(k))) { match = q; break; }
        }
      }
    }
    if (match) {
      dupes++;
      for (const f of ['en', 'ar', 'cuisine', 'opening_hours', 'website', 'phone']) {
        if (!match[f] && p[f]) match[f] = p[f];
      }
      keys.forEach((k) => match.keys.add(k));
      continue;
    }
    p.keys = keys;
    const c = cell(p.lat, p.lng);
    if (!grid.has(c)) grid.set(c, []);
    grid.get(c).push(p);
    kept.push(p);
  }

  for (const p of kept) p.area = nearestArea(p);

  const counts = { food: 0, cafe: 0, fun: 0, tour: 0 };
  for (const p of kept) counts[p.category]++;

  if (kept.length < 500) {
    throw new Error(`Only ${kept.length} places found — something is wrong, not saving.`);
  }

  // One record per line: [name, arabic name, category, lat, lng, kind,
  // cuisine, nearest area index, opening hours]
  const CATS = ['food', 'cafe', 'fun', 'tour'];
  kept.sort((a, b) => a.lat - b.lat || a.lng - b.lng);
  const rows = kept.map((p) => JSON.stringify([
    p.name, p.ar && p.ar !== p.name ? p.ar : '', CATS.indexOf(p.category),
    +p.lat.toFixed(5), +p.lng.toFixed(5), p.kind, p.cuisine, p.area, p.opening_hours,
  ]));
  writeFileSync('app/data/places.json', '[\n' + rows.join(',\n') + '\n]\n');

  const stats = {
    updated: new Date().toISOString().slice(0, 10),
    tiles: tiles.length, rawCount, skippedNoName, skippedPrivate, dupes,
    total: kept.length, counts,
  };
  writeFileSync('app/data/stats.json', JSON.stringify(stats, null, 2) + '\n');
  console.log(stats);

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `### Places from OpenStreetMap\n\n` +
      `- ${tiles.length} map tiles, ${rawCount} raw objects\n` +
      `- skipped ${skippedNoName} without a name, ${skippedPrivate} private\n` +
      `- removed ${dupes} duplicates\n` +
      `- **${kept.length} places**\n\n` +
      `| Category | Places |\n|---|---:|\n` +
      `| Eat | ${counts.food} |\n| Coffee | ${counts.cafe} |\n` +
      `| Wander | ${counts.fun} |\n| Explore | ${counts.tour} |\n\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
