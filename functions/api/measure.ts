/**
 * POST /api/measure: looks up the building outline for a typed street address.
 *
 * Uses the free, keyless USA Structures service. The typed address is not stored
 * or logged, and only its house number and ZIP (or city) leave this function.
 */
import { PRICING } from '../../src/lib/booking/config.ts';
import { BUILDINGS_QUERY_URL, buildingQuery, matchBuilding, parseAddress, type Building, type Ring } from '../../src/lib/booking/measure.ts';

const TIMEOUT_MS = 5000;
/** Answers kept in this server instance for 30 minutes, so repeat lookups skip the upstream call. */
const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; body: Record<string, unknown> }>();
const RATE = { windowMs: 10 * 60 * 1000, max: 10 };
// Per-isolate only: a speed bump, not a guarantee. Production needs a Cloudflare rate-limit rule.
const hits = new Map<string, number[]>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const isPreviewHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');

export const onRequestPost = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  if (!PRICING.approved && !isPreviewHost(url.hostname)) return json(403, { ok: false, reason: 'unavailable' });
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) return json(403, { ok: false, reason: 'unavailable' });
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json(415, { ok: false, reason: 'unavailable' });

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE.windowMs);
  if (recent.length >= RATE.max) return json(429, { ok: false, reason: 'unavailable' });
  hits.set(ip, [...recent, now]);

  let address = '';
  try {
    const text = await request.text();
    if (text.length > 1024) return json(413, { ok: false, reason: 'input' });
    address = String(JSON.parse(text).address ?? '');
  } catch {
    return json(400, { ok: false, reason: 'input' });
  }
  const parsed = parseAddress(address);
  if (!parsed) return json(422, { ok: false, reason: 'input' });

  const cacheKey = `${parsed.street}|${parsed.city}|${parsed.zip}`;
  const kept = cache.get(cacheKey);
  if (kept && now - kept.at < CACHE_MS) return json(200, kept.body);

  try {
    const res = await fetch(BUILDINGS_QUERY_URL, { method: 'POST', body: buildingQuery(parsed), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = (await res.json()) as { features?: { attributes: Building; geometry?: { rings?: Ring[] } }[]; error?: unknown; exceededTransferLimit?: boolean };
    // A truncated list could hide a second matching building, so it is not trusted.
    if (!res.ok || data.error || !data.features || data.exceededTransferLimit) return json(502, { ok: false, reason: 'unavailable' });
    const match = matchBuilding(parsed, data.features.map((f) => ({ ...f.attributes, rings: f.geometry?.rings })));
    let body: Record<string, unknown>;
    if ('reason' in match) body = { ok: false, reason: match.reason };
    else {
      // The outline goes back only for a simple single-part shape; otherwise no image outline is drawn.
      const rings = match.building.rings;
      const ring = rings?.length === 1 && rings[0].length >= 4 && rings[0].length <= 300 ? rings[0] : undefined;
      body = { ok: true, footprintSqft: match.footprintSqft, address: match.address, ...(ring ? { ring } : {}) };
    }
    if (cache.size >= 500) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { at: now, body });
    return json(200, body);
  } catch {
    return json(502, { ok: false, reason: 'unavailable' });
  }
};

export const onRequest = async () => json(405, { ok: false, reason: 'unavailable' });
