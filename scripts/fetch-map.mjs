// Downloads the main roads and the Nile of Greater Cairo from OpenStreetMap,
// simplifies the lines and writes app/data/map.json for the app's own map.
// Lines are stored as integers (degrees × 1e5), each point as a difference
// from the previous one, which keeps the file small.

import { writeFileSync, appendFileSync } from 'node:fs';

const BBOX = { south: 29.8, west: 30.78, north: 30.27, east: 31.8 };
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function overpass(q, label) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    const url = ENDPOINTS[(attempt - 1) % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'netqabel-fein-importer/1.0',
        },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(300_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.remark && /runtime error|timed out/i.test(json.remark)) throw new Error(json.remark);
      return json.elements || [];
    } catch (err) {
      const wait = Math.min(60_000, 5_000 * attempt);
      console.log(`  ${label}: attempt ${attempt} failed (${err.message}), retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
  throw new Error(`${label}: gave up`);
}

// Douglas–Peucker simplification on [lng, lat] points.
function simplify(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let t = ((px - ax) * dx + (py - ay) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - px;
      const ey = ay + t * dy - py;
      const d = ex * ex + ey * ey;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol * tol) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function encode(pts) {
  const out = [];
  let px = 0;
  let py = 0;
  for (const [lng, lat] of pts) {
    const x = Math.round(lng * 1e5);
    const y = Math.round(lat * 1e5);
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

function tiles(rows, cols) {
  const out = [];
  const h = (BBOX.north - BBOX.south) / rows;
  const w = (BBOX.east - BBOX.west) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = BBOX.south + r * h;
      const W = BBOX.west + c * w;
      out.push(`${s.toFixed(4)},${W.toFixed(4)},${(s + h).toFixed(4)},${(W + w).toFixed(4)}`);
    }
  }
  return out;
}

const CLASS = {
  motorway: 'major', trunk: 'major', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary',
};
const TOL = { major: 0.00012, primary: 0.00012, secondary: 0.00015, tertiary: 0.0002, river: 0.0001 };

async function main() {
  const lines = { major: [], primary: [], secondary: [], tertiary: [], river: [] };
  const seen = new Set();
  const list = tiles(3, 4);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const q = `[out:json][timeout:240];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](${b});
  way["waterway"="river"](${b});
);
out geom;`;
    const els = await overpass(q, `map tile ${i + 1}/${list.length}`);
    for (const el of els) {
      if (el.type !== 'way' || !el.geometry || seen.has(el.id)) continue;
      seen.add(el.id);
      const t = el.tags || {};
      const cls = t.waterway === 'river' ? 'river' : CLASS[t.highway];
      if (!cls) continue;
      const pts = el.geometry.map((g) => [g.lon, g.lat]);
      const simple = simplify(pts, TOL[cls]);
      if (simple.length >= 2) lines[cls].push(encode(simple));
    }
    console.log(`  map tile ${i + 1}/${list.length}: ${els.length} ways`);
    await sleep(1500);
  }

  const counts = Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, v.length]));
  console.log(counts);
  if (lines.major.length + lines.primary.length < 100) throw new Error('Too few roads, not saving.');

  const body = JSON.stringify({ scale: 1e5, lines });
  writeFileSync('app/data/map.json', body + '\n');
  const kb = Math.round(body.length / 1024);
  console.log(`map.json: ${kb} KB`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `### Map\n\n${Object.entries(counts).map(([k, v]) => `- ${k}: ${v} lines`).join('\n')}\n- file size: ${kb} KB\n\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
