import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/api/book.ts';
import { DEFAULT_SELECTION } from '../../src/lib/booking/pricing.ts';
import { dateBounds, pacificToday } from '../../src/lib/booking/validate.ts';

const base = () => ({
  selection: { ...DEFAULT_SELECTION, primary: 'roof', roofType: 'flat' },
  contact: { firstName: 'Test', lastName: 'Person', email: 'test@example.test', phone: '(206) 555-0100', consent: true },
  schedule: { date: dateBounds(pacificToday()).min, window: 'Morning (8–11 am)', address: '1 Test St, Everett, WA', notes: '' },
  clientTotal: 535 as number | null,
  idempotencyKey: crypto.randomUUID(),
});
let ip = 0;
async function send(payload: unknown, opts: { env?: object; host?: string; photos?: Blob[]; honeypot?: string; ip?: string; origin?: string } = {}) {
  const form = new FormData();
  form.set('payload', JSON.stringify(payload));
  if (opts.honeypot) form.set('company_website', opts.honeypot);
  for (const p of opts.photos ?? []) form.append('photos', p, 'x.jpg');
  const request = new Request(`https://${opts.host ?? 'branch.jbaroofingwa.pages.dev'}/api/book`, {
    method: 'POST', body: form,
    headers: { 'CF-Connecting-IP': opts.ip ?? `10.0.0.${++ip}`, ...(opts.origin ? { Origin: opts.origin } : {}) },
  });
  const res = await onRequestPost({ request, env: opts.env ?? {} });
  return { status: res.status, body: (await res.json()) as any };
}
const jpg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], { type: 'image/jpeg' });

test('test mode validates but says nothing was stored or delivered', async () => {
  const r = await send(base(), { photos: [jpg] });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.mode, r.body.stored, r.body.delivered, r.body.total, r.body.photoCount], ['test', false, false, 535, 1]);
  assert.match(r.body.reference, /^JBA-\d{8}-[A-Z2-9]{6}$/);
});

test('stores a full record when a store is bound, once per idempotency key', async () => {
  const saved = new Map<string, any>();
  const env = { BOOKING_KV: { get: async () => null, put: async (k: string, v: any) => void saved.set(k, v) } };
  const p = base();
  const a = await send(p, { env, photos: [jpg] });
  const b = await send(p, { env });
  assert.equal(a.body.stored, true);
  assert.equal(b.body.reference, a.body.reference);
  assert.equal([...saved.keys()].filter((k) => k.startsWith('booking:')).length, 1);
  const rec = JSON.parse(saved.get(`booking:${a.body.reference}`));
  assert.equal(rec.status, 'requested');
  assert.equal(rec.quote.total, 535);
  assert.equal(rec.schedule.address, p.schedule.address);
});

test('failed storage is reported as failure, never success', async () => {
  const env = { BOOKING_KV: { get: async () => null, put: async () => { throw new Error('down'); } } };
  const r = await send(base(), { env });
  assert.equal(r.status, 502);
  assert.equal(r.body.ok, false);
});

test('server rejects bad totals, dates, fields, files, bots and foreign origins', async () => {
  assert.equal((await send({ ...base(), clientTotal: 1 })).status, 409);
  const dated = (date: string) => ({ ...base(), schedule: { ...base().schedule, date } });
  assert.equal((await send(dated('2020-01-01'))).body.fields.date.length > 0, true);
  assert.equal((await send(dated('2027-13-40'))).status, 422);
  assert.equal((await send({ ...base(), contact: { ...base().contact, consent: false } })).status, 422);
  assert.equal((await send({ ...base(), selection: { ...base().selection, roofSqft: 999999 } })).status, 422);
  assert.equal((await send(base(), { photos: [new Blob(['<svg/>'])] })).status, 422);
  assert.equal((await send(base(), { photos: Array(7).fill(jpg) })).status, 422);
  assert.equal((await send(base(), { honeypot: 'x' })).status, 400);
  assert.equal((await send(base(), { origin: 'https://evil.example' })).status, 403);
});

test('unapproved pricing is refused on the production domain', async () => {
  assert.equal((await send(base(), { host: 'jbaroofpro.com' })).status, 403);
});

test('3 stories becomes a quote request; unknown city is flagged', async () => {
  const p = base();
  const r = await send({ ...p, selection: { ...p.selection, stories: 3 }, clientTotal: null, schedule: { ...p.schedule, address: '100 Everett Ave, Tacoma, WA' } });
  assert.deepEqual([r.body.kind, r.body.total, r.body.serviceAreaReview], ['quote_request', null, true]);
});

test('rate limit', async () => {
  let last = 0;
  for (let i = 0; i < 9; i++) last = (await send(base(), { ip: '9.9.9.9' })).status;
  assert.equal(last, 429);
});
