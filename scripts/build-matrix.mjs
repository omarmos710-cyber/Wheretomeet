// Pre-computes driving times across Greater Cairo with the free public OSRM
// server, so the app needs no routing API (and no key) at all.
//
// Cairo is cut into cells of about 2 × 2 km. Every cell that holds a place or
// an area gets one representative point (the place closest to the middle of
// the cell's places, so it sits on a real street). OSRM gives the free-flow
// driving time between every pair of cells. The app adds the short hop inside
// a cell and Cairo traffic factors on top.
//
// Output: app/data/matrix.json
//   cells:   [[gridLat, gridLng, lat, lng], ...]
//   minutes: base64 of N×N bytes, row = from, column = to; 255 = unknown

import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

export const CELL_LAT = 0.02;
export const CELL_LNG = 0.022;

const SERVERS = [
  'https://router.project-osrm.org/table/v1/driving/',
  'https://routing.openstreetmap.de/routed-car/table/v1/driving/',
];
const CHUNK = 50; // 50 sources + 50 destinations = 100 points per request
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const places = JSON.parse(readFileSync('app/data/places.json', 'utf8'));
const areas = JSON.parse(readFileSync('app/data/areas.json', 'utf8'));

const groups = new Map();
const add = (lat, lng) => {
  const gi = Math.floor(lat / CELL_LAT);
  const gj = Math.floor(lng / CELL_LNG);
  const k = `${gi}:${gj}`;
  if (!groups.has(k)) groups.set(k, { gi, gj, pts: [] });
  groups.get(k).pts.push([lat, lng]);
};
for (const p of places) add(p[3], p[4]);
for (const a of areas) add(a.lat, a.lng);

const cells = [...groups.values()].map(({ gi, gj, pts }) => {
  const mLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const mLng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let best = pts[0];
  let bestD = Infinity;
  for (const p of pts) {
    const d = (p[0] - mLat) ** 2 + (p[1] - mLng) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  return [gi, gj, +best[0].toFixed(5), +best[1].toFixed(5)];
});
cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const N = cells.length;
console.log(`${N} cells, ${N * N} pairs`);

const minutes = new Uint8Array(N * N).fill(255);

async function table(src, dst) {
  const pts = [...src, ...dst].map((i) => `${cells[i][3]},${cells[i][2]}`).join(';');
  const qs = `?sources=${src.map((_, k) => k).join(';')}` +
    `&destinations=${dst.map((_, k) => k + src.length).join(';')}&annotations=duration`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const server = SERVERS[(attempt - 1) % SERVERS.length];
    try {
      const res = await fetch(server + pts + qs, {
        headers: { 'User-Agent': 'netqabel-fein-importer/1.0' },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.code !== 'Ok') throw new Error(json.code);
      return json.durations;
    } catch (err) {
      const wait = 3_000 * attempt;
      console.log(`  attempt ${attempt} failed (${err.message}), retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
  return null;
}

const chunks = [];
for (let i = 0; i < N; i += CHUNK) chunks.push([...Array(Math.min(CHUNK, N - i)).keys()].map((k) => k + i));

let done = 0;
let failed = 0;
const total = chunks.length * chunks.length;
for (const src of chunks) {
  for (const dst of chunks) {
    const d = await table(src, dst);
    done++;
    if (!d) { failed++; continue; }
    src.forEach((si, a) => dst.forEach((di, b) => {
      const s = d[a]?.[b];
      if (s != null) minutes[si * N + di] = Math.min(254, Math.round(s / 60));
    }));
    if (done % 10 === 0 || done === total) console.log(`  ${done}/${total} requests`);
    await sleep(1100); // the public server asks for at most 1 request a second
  }
}

let known = 0;
for (const m of minutes) if (m !== 255) known++;
const coverage = Math.round((known / (N * N)) * 100);
console.log(`coverage ${coverage}%, ${failed} failed requests`);

writeFileSync('app/data/matrix.json', JSON.stringify({
  cellLat: CELL_LAT, cellLng: CELL_LNG, cells,
  minutes: Buffer.from(minutes).toString('base64'),
}) + '\n');

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `### Travel times\n\n- ${N} cells of about 2 km\n- ${N * N} driving times, ${coverage}% from OSRM` +
    ` (the rest use the distance estimate)\n- ${failed} of ${total} requests failed\n\n`);
}
