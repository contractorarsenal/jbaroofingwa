import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/api/book.ts';
import { DEFAULT_SELECTION } from '../../src/lib/booking/pricing.ts';
import { dateBounds, pacificToday } from '../../src/lib/booking/validate.ts';

const base = () => ({
  selection: { ...DEFAULT_SELECTION, primary: 'roof', roofType: 'flat' },
  contact: { firstName: 'Test', lastName: 'Person', email: 'test@example.test', phone: '(206) 555-0100', consent: true },
  schedule: { date: dateBounds(pacificToday()).min, window: 'Morning (8–11 am)', address: '1 Test St, Everett, WA', notes: 'Gate code 0000' },
  clientTotal: 535 as number | null,
  idempotencyKey: crypto.randomUUID(),
});
let ip = 0;
async function send(payload: unknown, opts: { host?: string; ip?: string; origin?: string; type?: string; raw?: string } = {}) {
  const request = new Request(`https://${opts.host ?? 'branch.jbaroofingwa.pages.dev'}/api/book`, {
    method: 'POST', body: opts.raw ?? JSON.stringify(payload),
    headers: { 'Content-Type': opts.type ?? 'application/json', 'CF-Connecting-IP': opts.ip ?? `10.0.0.${++ip}`, ...(opts.origin ? { Origin: opts.origin } : {}) },
  });
  const res = await onRequestPost({ request });
  return { status: res.status, body: (await res.json()) as any };
}

test('returns the email fields, priced by the server', async () => {
  const r = await send(base());
  assert.equal(r.status, 200);
  assert.match(r.body.reference, /^JBA-\d{8}-[A-Z2-9]{6}$/);
  const f = r.body.fields;
  assert.equal(f['Estimated total'], '$535');
  assert.equal(f['Itemized price'].includes('TOTAL: $535'), true);
  assert.equal(f.Services, 'Roof cleaning & moss removal');
  assert.equal(f.email, 'test@example.test');
  assert.equal(f.replyto, 'test@example.test');
  assert.equal(f.phone, '(206) 555-0100');
  assert.equal(f['Service address'], '1 Test St, Everett, WA');
  assert.equal(f['Preferred date'], base().schedule.date);
  assert.equal(f['Customer notes'], 'Gate code 0000');
  assert.equal(f['Pricing status'].startsWith('DEMONSTRATION'), true);
  assert.equal(f['Request type'].includes('NOT confirmed'), true);
  assert.equal(f.subject.startsWith('[STAGING TEST]'), true);
  assert.equal(f['Roof details'].includes('Roof size:'), true);
  assert.equal('access_key' in f, false);
  assert.equal(JSON.stringify(r.body).includes('182066d1'), false);
});

test('the reference is stable for a retry and differs between requests', async () => {
  const p = base();
  const a = await send(p);
  const b = await send(p);
  const c = await send(base());
  assert.equal(a.body.reference, b.body.reference);
  assert.notEqual(a.body.reference, c.body.reference);
});

test('a bundle lists every service, discount and add-on', async () => {
  const p = base();
  const r = await send({ ...p, selection: { ...p.selection, addGuards: true, guardType: 'aluminum', gutterFeet: 280, roofSqft: 6000, moss: 'heavy', program: 'annual' }, clientTotal: 3820 });
  assert.equal(r.status, 200);
  const f = r.body.fields;
  assert.equal(f['Estimated total'], '$3,820');
  assert.match(f.Services, /Roof cleaning/);
  assert.match(f.Services, /Gutter guards/);
  assert.match(f['Add-ons'], /Gutter guards \(added\)/);
  assert.match(f['Itemized price'], /Bundle: 10% off/);
  assert.match(f['Gutter details'], /280 ft/);
});

test('the browser price is only compared, never used', async () => {
  const r = await send({ ...base(), clientTotal: 1 });
  assert.equal(r.status, 409);
  assert.equal(r.body.fields, undefined);
  assert.equal(r.body.total, 535);
});

test('server rejects bad dates, fields, types, bots and foreign origins', async () => {
  const dated = (date: string) => ({ ...base(), schedule: { ...base().schedule, date } });
  assert.equal((await send(dated('2020-01-01'))).body.fields.date.length > 0, true);
  assert.equal((await send(dated('2027-13-40'))).status, 422);
  assert.equal((await send({ ...base(), contact: { ...base().contact, consent: false } })).status, 422);
  assert.equal((await send({ ...base(), contact: { ...base().contact, email: 'nope' } })).status, 422);
  assert.equal((await send({ ...base(), contact: { ...base().contact, phone: '123' } })).status, 422);
  assert.equal((await send({ ...base(), selection: { ...base().selection, roofSqft: 999999 } })).status, 422);
  assert.equal((await send({ ...base(), company_website: 'x' })).status, 400);
  assert.equal((await send(base(), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await send(null, { type: 'text/plain', raw: 'x' })).status, 415);
  assert.equal((await send(null, { raw: '{broken' })).status, 400);
  assert.equal((await send({ ...base(), idempotencyKey: 'short' })).status, 400);
});

test('unapproved pricing is refused on the production domain', async () => {
  assert.equal((await send(base(), { host: 'jbaroofpro.com' })).status, 403);
});

test('3 stories becomes a quote request; unknown city is flagged', async () => {
  const p = base();
  const r = await send({ ...p, selection: { ...p.selection, stories: 3 }, clientTotal: null, schedule: { ...p.schedule, address: '100 Everett Ave, Tacoma, WA' } });
  assert.deepEqual([r.body.kind, r.body.total, r.body.serviceAreaReview], ['quote_request', null, true]);
  assert.equal(r.body.fields['Estimated total'], 'To be quoted by JBA');
  assert.equal(r.body.fields['Address outside listed cities'].startsWith('YES'), true);
});

test('rate limit', async () => {
  let last = 0;
  for (let i = 0; i < 9; i++) last = (await send(base(), { ip: '9.9.9.9' })).status;
  assert.equal(last, 429);
});
