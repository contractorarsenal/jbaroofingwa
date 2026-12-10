/**
 * POST /api/book: Instant Book request intake (multipart/form-data:
 * `payload` JSON, `company_website` honeypot, `photos` files).
 *
 * Delivery in this build:
 *   - `BOOKING_KV` bound  → the request is stored there before success is reported.
 *   - not bound           → TEST MODE: validated and priced, then discarded.
 *                           The response says `stored: false`, and the page
 *                           tells the visitor nothing was sent to JBA.
 * No email or SMS is sent by this function. Notifications need JBA's approval.
 * Nothing about the customer is ever logged.
 */
import { PRICING } from '../../src/lib/booking/config.ts';
import { addressInServiceArea } from '../../src/lib/booking/areas.ts';
import { parseSelection, requestQuote, validateContact, validateSchedule, type Contact, type Schedule } from '../../src/lib/booking/validate.ts';

interface BookingStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string | ArrayBuffer, options?: { expirationTtl?: number }): Promise<void>;
}
interface Env { BOOKING_KV?: BookingStore }

const MAX_BODY = PRICING.booking.maxPhotos * PRICING.booking.maxPhotoBytes + 64 * 1024;
const RATE = { windowMs: 10 * 60 * 1000, max: 8 };
const RETENTION_SECONDS = 60 * 60 * 24 * 90;
// Per-isolate only: a speed bump, not a guarantee. Production needs a Cloudflare rate-limit rule.
const hits = new Map<string, number[]>();
const seen = new Map<string, unknown>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const isPreviewHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');

function imageType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(4, 8) === 'ftyp' && /^(heic|heix|mif1|msf1|heif)$/.test(text(8, 12))) return 'heic';
  return null;
}

function reference(): string {
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => alphabet[b % alphabet.length]).join('');
  return `JBA-${day}-${rand}`;
}

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const url = new URL(request.url);
  if (!PRICING.approved && !isPreviewHost(url.hostname)) return json(403, { ok: false, error: 'Online booking is not open yet. Please call (206) 474-5996.' });

  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) return json(403, { ok: false, error: 'Request blocked.' });
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data')) return json(415, { ok: false, error: 'Unsupported request.' });
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return json(413, { ok: false, error: 'Upload is too large.' });

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE.windowMs);
  if (recent.length >= RATE.max) return json(429, { ok: false, error: 'Too many requests. Please wait a few minutes or call (206) 474-5996.' });
  hits.set(ip, [...recent, now]);

  let form: FormData;
  let body: { selection?: unknown; contact?: Contact; schedule?: Schedule; clientTotal?: number | null; idempotencyKey?: string };
  try {
    form = await request.formData();
    body = JSON.parse(String(form.get('payload')));
    if (!body || typeof body !== 'object') throw new Error('shape');
  } catch {
    return json(400, { ok: false, error: 'We could not read that request.' });
  }
  if (form.get('company_website')) return json(400, { ok: false, error: 'Request blocked.' });

  const key = String(body.idempotencyKey ?? '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) return json(400, { ok: false, error: 'We could not read that request.' });
  if (seen.has(key)) return json(200, seen.get(key));

  const selection = parseSelection(body.selection);
  if (!selection) return json(422, { ok: false, error: 'Some selections are not valid. Please review your quote.' });

  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const c = (body.contact ?? {}) as Partial<Contact>;
  const s = (body.schedule ?? {}) as Partial<Schedule>;
  const contact: Contact = { firstName: str(c.firstName), lastName: str(c.lastName), email: str(c.email), phone: str(c.phone), consent: c.consent === true };
  const schedule: Schedule = { date: str(s.date), window: str(s.window), address: str(s.address), notes: str(s.notes) };
  const fields = { ...validateContact(contact), ...validateSchedule(schedule) };
  if (Object.keys(fields).length) return json(422, { ok: false, error: 'Please check the highlighted fields.', fields });

  const { quote, kind } = requestQuote(selection);
  if (!quote.manual) {
    if (!quote.complete) return json(422, { ok: false, error: 'Your quote is missing details.' });
    if (body.clientTotal !== quote.total) return json(409, { ok: false, error: 'The price changed. Please review your quote and try again.', total: quote.total });
  }

  const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string');
  if (files.length > PRICING.booking.maxPhotos) return json(422, { ok: false, error: `Add up to ${PRICING.booking.maxPhotos} photos.` });
  const photos: { bytes: ArrayBuffer; ext: string }[] = [];
  for (const file of files) {
    if (file.size > PRICING.booking.maxPhotoBytes) return json(422, { ok: false, error: 'Each photo must be 6 MB or smaller.' });
    const bytes = await file.arrayBuffer();
    const ext = imageType(new Uint8Array(bytes.slice(0, 12)));
    if (!ext) return json(422, { ok: false, error: 'Photos must be JPG, PNG, WEBP or HEIC images.' });
    photos.push({ bytes, ext });
  }

  const ref = reference();
  const needsReview = !addressInServiceArea(schedule.address);
  const record = {
    reference: ref,
    status: 'requested', // never "booked": JBA has not accepted anything yet
    kind,
    receivedAt: new Date().toISOString(),
    pricingVersion: PRICING.version,
    selection,
    quote,
    contact,
    schedule,
    serviceAreaReview: needsReview,
    photos: photos.map((p, i) => `photo:${ref}:${i}.${p.ext}`),
  };

  const store = env.BOOKING_KV;
  if (store) {
    try {
      for (const [i, p] of photos.entries()) await store.put(record.photos[i], p.bytes, { expirationTtl: RETENTION_SECONDS });
      await store.put(`booking:${ref}`, JSON.stringify(record), { expirationTtl: RETENTION_SECONDS });
    } catch {
      console.error('[book] storage failed', ref);
      return json(502, { ok: false, error: "We couldn't save your request. Please try again or call (206) 474-5996." });
    }
  }

  const result = {
    ok: true,
    reference: ref,
    kind,
    stored: Boolean(store),
    delivered: false,
    mode: store ? 'stored' : 'test',
    total: quote.manual ? null : quote.total,
    serviceAreaReview: needsReview,
    photoCount: photos.length,
  };
  seen.set(key, result);
  if (seen.size > 500) seen.clear();
  return json(200, result);
};

export const onRequest = async () => json(405, { ok: false, error: 'Method not allowed.' });
