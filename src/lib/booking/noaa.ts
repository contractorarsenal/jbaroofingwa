/**
 * Sharper aerial photo where NOAA has flown: the 2025 NOAA NGS orthoimagery of
 * Everett, WA (25 cm per pixel, CC0 public domain, InPort item 76341).
 *
 * The files are cloud-optimized GeoTIFFs on NOAA's public Azure storage, which
 * allows range requests from any site. The browser fetches only the 512 px
 * blocks around one house (usually 1 to 4, about 0.8 MB each) and decodes them
 * with the built-in DecompressionStream. No server, key or account is involved.
 * Anything unexpected returns null and the page uses the USGS photo instead.
 */
import type { Ring } from './measure.ts';

export const NOAA_BASE = 'https://coastalimagery.blob.core.windows.net/digitalcoast/EverettWA_RGBN_2025_10370/';
export const NOAA_CREDIT_URL = 'https://www.fisheries.noaa.gov/inport/item/76341';

/** Each file is named by its top-left corner in UTM 10N metres and covers about 3,010 m square. */
const FILES = '552000e5310000n 552000e5313000n 552000e5316000n 555000e5307000n 555000e5310000n 555000e5313000n 555000e5316000n 555000e5319000n 555000e5322000n 558000e5310000n 558000e5313000n 558000e5316000n 558000e5319000n 558000e5322000n 558000e5325000n 558000e5328000n 561000e5316000n 561000e5319000n 561000e5322000n 561000e5325000n 564000e5322000n 564000e5325000n'.split(' ');

/** Output picture in native pixels (25 cm each): 100 m by 67 m, the same 3:2 frame as the page. */
const OUT = { width: 400, height: 267 };

export function mercatorToLonLat([x, y]: [number, number]): [number, number] {
  const R = 6378137;
  return [((x / R) * 180) / Math.PI, ((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180) / Math.PI];
}

/** Longitude/latitude to UTM zone 10N metres (GRS80; the WGS84 vs NAD83 shift is about 1 m and is not applied). */
export function toUtm10([lon, lat]: [number, number]): [number, number] {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2), e4 = e2 * e2, e6 = e4 * e2;
  const phi = (lat * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2, C = ep2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (((lon + 123) * Math.PI) / 180);
  const M = a * ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi - ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi)
    + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) - ((35 * e6) / 3072) * Math.sin(6 * phi));
  const x = k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5) / 120) + 500000;
  const y = k0 * (M + N * Math.tan(phi) * (A * A / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6) / 720));
  return [x, y];
}

interface Header { width: number; height: number; tile: number; spp: number; offsets: number[]; counts: number[]; x0: number; y0: number; res: number }
const headers = new Map<string, Promise<Header | null>>();

async function range(url: string, start: number, length: number, signal?: AbortSignal) {
  const res = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` }, signal });
  if (res.status !== 206 && res.status !== 200) throw new Error(`range ${res.status}`);
  return new DataView(await res.arrayBuffer());
}

/** Reads the first image directory of a little-endian classic TIFF; anything else is refused. */
async function readHeader(url: string, signal?: AbortSignal): Promise<Header | null> {
  const v = await range(url, 0, 65536, signal);
  if (v.getUint16(0) !== 0x4949 || v.getUint16(2, true) !== 42) return null;
  const at = v.getUint32(4, true);
  const count = v.getUint16(at, true);
  const tags = new Map<number, { type: number; n: number; pos: number }>();
  for (let i = 0; i < count; i++) {
    const p = at + 2 + i * 12;
    tags.set(v.getUint16(p, true), { type: v.getUint16(p + 2, true), n: v.getUint32(p + 4, true), pos: p + 8 });
  }
  const size = (t: number) => ({ 3: 2, 4: 4, 12: 8, 16: 8 })[t] ?? 0;
  const values = (tag: number): number[] => {
    const t = tags.get(tag);
    if (!t) return [];
    const s = size(t.type);
    const base = t.n * s > 4 ? v.getUint32(t.pos, true) : t.pos;
    if (base + t.n * s > v.byteLength) throw new Error('header beyond first block');
    return Array.from({ length: t.n }, (_, i) => {
      const p = base + i * s;
      return t.type === 3 ? v.getUint16(p, true) : t.type === 4 ? v.getUint32(p, true) : t.type === 12 ? v.getFloat64(p, true) : Number(v.getBigUint64(p, true));
    });
  };
  const [width] = values(256), [height] = values(257), [compression] = values(259), [spp] = values(277);
  const [planar] = values(284), [predictor] = values(317), [tile] = values(322), bits = values(258);
  if (compression !== 8 || planar !== 1 || predictor !== 2 || tile !== values(323)[0] || bits.some((b) => b !== 8) || spp < 3) return null;
  const [res] = values(33550), tie = values(33922);
  return { width, height, tile, spp, offsets: values(324), counts: values(325), x0: tie[3] - tie[0] * res, y0: tie[4] + tie[1] * res, res };
}

async function readTile(url: string, h: Header, index: number, signal?: AbortSignal): Promise<Uint8Array> {
  const packed = await range(url, h.offsets[index], h.counts[index], signal);
  const stream = new Blob([packed.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  // Undo horizontal differencing (predictor 2), row by row, per sample.
  const row = h.tile * h.spp;
  for (let r = 0; r < h.tile; r++) for (let i = r * row + h.spp; i < (r + 1) * row; i++) data[i] = (data[i] + data[i - h.spp]) & 255;
  return data;
}

export interface NoaaView { rgba: Uint8ClampedArray<ArrayBuffer>; width: number; height: number; points: [number, number][] }

/** The photo around the building and its outline in that photo's pixels, or null when not covered. */
export async function noaaView(ring: Ring, signal?: AbortSignal): Promise<NoaaView | null> {
  const utm = ring.map((p) => toUtm10(mercatorToLonLat(p)));
  const xs = utm.map((p) => p[0]), ys = utm.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const half = { x: (OUT.width * 0.25) / 2, y: (OUT.height * 0.25) / 2 };
  if (Math.max(...xs) - Math.min(...xs) > half.x * 1.6 || Math.max(...ys) - Math.min(...ys) > half.y * 1.6) return null; // too big for the frame
  // One file must hold the whole frame; near a file edge, the USGS photo is used instead.
  const name = FILES.find((f) => {
    const e = Number(f.slice(0, 6)), n = Number(f.slice(7, 14));
    return cx - half.x >= e && cx + half.x <= e + 3000 && cy + half.y <= n && cy - half.y >= n - 3000;
  });
  if (!name) return null;
  const url = `${NOAA_BASE}${name}.tif`;
  if (!headers.has(url)) headers.set(url, readHeader(url, signal).catch(() => null));
  const h = await headers.get(url)!;
  if (!h || h.res !== 0.25) return null;

  const left = Math.round((cx - half.x - h.x0) / h.res), top = Math.round((h.y0 - (cy + half.y)) / h.res);
  if (left < 0 || top < 0 || left + OUT.width > h.width || top + OUT.height > h.height) return null;
  const across = Math.ceil(h.width / h.tile);
  const rgba = new Uint8ClampedArray(OUT.width * OUT.height * 4);
  const jobs: Promise<void>[] = [];
  for (let ty = Math.floor(top / h.tile); ty <= Math.floor((top + OUT.height - 1) / h.tile); ty++) {
    for (let tx = Math.floor(left / h.tile); tx <= Math.floor((left + OUT.width - 1) / h.tile); tx++) {
      jobs.push(readTile(url, h, ty * across + tx, signal).then((data) => {
        for (let y = 0; y < OUT.height; y++) {
          const sy = top + y - ty * h.tile;
          if (sy < 0 || sy >= h.tile) continue;
          for (let x = 0; x < OUT.width; x++) {
            const sx = left + x - tx * h.tile;
            if (sx < 0 || sx >= h.tile) continue;
            const s = (sy * h.tile + sx) * h.spp, d = (y * OUT.width + x) * 4;
            rgba[d] = data[s]; rgba[d + 1] = data[s + 1]; rgba[d + 2] = data[s + 2]; rgba[d + 3] = 255;
          }
        }
      }));
    }
  }
  await Promise.all(jobs);
  // Blank (no-data) areas mean the flight did not cover this spot.
  let empty = 0;
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] + rgba[i + 1] + rgba[i + 2] === 0) empty++;
  if (empty > (OUT.width * OUT.height) / 20) return null;
  const x0 = h.x0 + left * h.res, y0 = h.y0 - top * h.res;
  return { rgba, width: OUT.width, height: OUT.height, points: utm.map(([x, y]) => [(x - x0) / h.res, (y0 - y) / h.res]) };
}
