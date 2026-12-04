// Reads a GeoJSON-sequence file made by `osmium export` and turns every feature
// into a simple object: { id, tags, lat, lng } (a centre point) and, for lines,
// the list of [lng, lat] points.

import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

function centre(g) {
  let pts;
  if (g.type === 'Point') return g.coordinates;
  if (g.type === 'LineString') pts = g.coordinates;
  else if (g.type === 'MultiLineString') pts = g.coordinates.flat();
  else if (g.type === 'Polygon') pts = g.coordinates[0];
  else if (g.type === 'MultiPolygon') pts = g.coordinates.map((p) => p[0]).flat();
  else return null;
  if (!pts || !pts.length) return null;
  let x = 0, y = 0;
  for (const [a, b] of pts) { x += a; y += b; }
  return [x / pts.length, y / pts.length];
}

export async function* readFeatures(file) {
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (let line of rl) {
    line = line.replace(/^\x1e/, '').trim();
    if (!line) continue;
    let f;
    try { f = JSON.parse(line); } catch { continue; }
    if (!f.geometry) continue;
    const c = centre(f.geometry);
    if (!c) continue;
    const tags = { ...(f.properties || {}) };
    const id = String(f.id ?? tags['@id'] ?? '');
    yield { id, tags, lng: c[0], lat: c[1], geometry: f.geometry };
  }
}
