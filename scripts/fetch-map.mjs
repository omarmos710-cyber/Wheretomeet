// Reads the main roads and the Nile of Greater Cairo from an OpenStreetMap extract,
// simplifies the lines and writes app/data/map.json for the app's own map.
// Lines are stored as integers (degrees × 1e5), each point as a difference
// from the previous one, which keeps the file small.

import { writeFileSync, appendFileSync } from 'node:fs';

import { readFeatures } from './osm-read.mjs';

const INPUT = process.argv[2] || 'osm/lines.geojsonseq';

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

const CLASS = {
  motorway: 'major', trunk: 'major', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary',
};
const TOL = { major: 0.00012, primary: 0.00012, secondary: 0.00015, tertiary: 0.0002, river: 0.0001 };

async function main() {
  const lines = { major: [], primary: [], secondary: [], tertiary: [], river: [] };
  for await (const el of readFeatures(INPUT)) {
    const t = el.tags;
    const cls = t.waterway === 'river' ? 'river' : CLASS[t.highway];
    if (!cls) continue;
    const g = el.geometry;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const pts of parts) {
      const simple = simplify(pts, TOL[cls]);
      if (simple.length >= 2) lines[cls].push(encode(simple));
    }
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
