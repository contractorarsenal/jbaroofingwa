/**
 * POST /api/book: validates an Instant Book request and prepares it for delivery.
 *
 * The page sends the customer's selections here first. This function rejects bad
 * input, recomputes the price itself (a browser-supplied total is only compared,
 * never used), and returns the exact email fields. The page then submits those
 * fields to Web3Forms and shows success only if Web3Forms confirms it.
 *
 * Web3Forms reserves server-side calls and attachments for paid plans, so the
 * request to Web3Forms is made by the browser. Nothing is stored here and nothing
 * about the customer is logged.
 */
import { PRICING } from '../../src/lib/booking/config.ts';
import { addressInServiceArea } from '../../src/lib/booking/areas.ts';
import { buildLead, referenceFor } from '../../src/lib/booking/lead.ts';
import { parseSelection, requestQuote, validateContact, validateSchedule, type Contact, type Schedule } from '../../src/lib/booking/validate.ts';

const MAX_BODY = 32 * 1024;
const RATE = { windowMs: 10 * 60 * 1000, max: 8 };
// Per-isolate only: a speed bump, not a guarantee. Production needs a Cloudflare rate-limit rule.
const hits = new Map<string, number[]>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const isPreviewHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');

export const onRequestPost = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const preview = isPreviewHost(url.hostname);
  if (!PRICING.approved && !preview) return json(403, { ok: false, error: 'Online booking is not open yet. Please call (206) 474-5996.' });

  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) return json(403, { ok: false, error: 'Request blocked.' });
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return json(415, { ok: false, error: 'Unsupported request.' });
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return json(413, { ok: false, error: 'That request is too large.' });

  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE.windowMs);
  if (recent.length >= RATE.max) return json(429, { ok: false, error: 'Too many requests. Please wait a few minutes or call (206) 474-5996.' });
  hits.set(ip, [...recent, now]);

  let body: { selection?: unknown; contact?: Contact; schedule?: Schedule; clientTotal?: number | null; idempotencyKey?: string; company_website?: string; sizeFromOutline?: unknown };
  try {
    body = JSON.parse(await request.text());
    if (!body || typeof body !== 'object') throw new Error('shape');
  } catch {
    return json(400, { ok: false, error: 'We could not read that request.' });
  }
  if (body.company_website) return json(400, { ok: false, error: 'Request blocked.' });

  const key = String(body.idempotencyKey ?? '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) return json(400, { ok: false, error: 'We could not read that request.' });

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

  const reference = await referenceFor(key);
  const serviceAreaReview = !addressInServiceArea(schedule.address);
  const lead = buildLead({ reference, kind, selection, quote, contact, schedule, serviceAreaReview, preview, sizeFromOutline: body.sizeFromOutline === true });

  return json(200, {
    ok: true,
    reference,
    kind,
    total: quote.manual ? null : quote.total,
    serviceAreaReview,
    fields: lead,
  });
};

export const onRequest = async () => json(405, { ok: false, error: 'Method not allowed.' });
