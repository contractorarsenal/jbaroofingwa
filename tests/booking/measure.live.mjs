// REAL DATA check, run by hand: node tests/booking/measure.live.mjs [per-town]
// Takes home addresses that OpenStreetMap contributors mapped (independent of the
// building dataset), runs them through the real /api/measure handler, and prints
// totals only. No address is written to disk or to the output.
import { onRequestPost } from '../../functions/api/measure.ts';

const PER_TOWN = Number(process.argv[2] ?? 15);
const TOWNS = { Everett: [47.979, -122.202], Marysville: [48.06, -122.165], 'Lake Stevens': [48.015, -122.07], 'Mount Vernon': [48.42, -122.32], Shoreline: [47.755, -122.34] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Planar area of a small outline, in square feet. */
function sqft(geometry) {
  const lat0 = geometry[0].lat * Math.PI / 180;
  const pts = geometry.map((p) => [p.lon * 111320 * Math.cos(lat0), p.lat * 110540]);
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(a / 2) * 10.7639;
}

const tally = {}, ratios = [], times = [];
let tried = 0, n = 0;
for (const [town, [lat, lon]] of Object.entries(TOWNS)) {
  const q = `[out:json][timeout:40];way["building"~"^(house|detached)$"]["addr:housenumber"]["addr:street"]["addr:postcode"](around:4000,${lat},${lon});out geom 400;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'roof-estimate-check/1.0' } });
  if (!res.ok) { console.log(`${town}: OpenStreetMap query failed (${res.status})`); continue; }
  const ways = (await res.json()).elements;
  const step = Math.max(1, Math.floor(ways.length / PER_TOWN));
  const sample = ways.filter((_, i) => i % step === 0).slice(0, PER_TOWN);
  console.log(`${town}: ${sample.length} mapped homes sampled`);
  for (const w of sample) {
    const t = w.tags;
    const address = `${t['addr:housenumber']} ${t['addr:street']}, ${t['addr:city'] ?? town}, WA ${t['addr:postcode']}`;
    const started = Date.now();
    const out = await onRequestPost({ request: new Request('http://localhost/api/measure', { method: 'POST', body: JSON.stringify({ address }), headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `live-${++n}` } }) });
    const body = await out.json();
    times.push(Date.now() - started);
    tried++;
    const key = body.ok ? 'estimate' : body.reason;
    tally[key] = (tally[key] ?? 0) + 1;
    if (body.ok && w.geometry?.length > 3) ratios.push(body.footprintSqft / sqft(w.geometry));
    await sleep(250);
  }
  await sleep(2000);
}

const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log('\nresults', tally, `of ${tried}`);
if (ratios.length) {
  const diff = ratios.map((r) => Math.abs(r - 1));
  console.log(`outline vs OpenStreetMap outline (two tracings, neither surveyed), n=${ratios.length}: median ratio ${median(ratios).toFixed(2)}, median difference ${(median(diff) * 100).toFixed(0)}%, within 15%: ${diff.filter((d) => d <= 0.15).length}, over 30%: ${diff.filter((d) => d > 0.3).length}`);
}
console.log(`median response ${median(times)} ms`);
