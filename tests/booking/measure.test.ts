// Every upstream response here is MOCKED. Real-data checks live in measure.live.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/api/measure.ts';
import { estimateRoofSqft, matchBuilding, parseAddress, buildingQuery, type Building } from '../../src/lib/booking/measure.ts';
import { DEFAULT_SELECTION, quote } from '../../src/lib/booking/pricing.ts';

const house: Building = { PROP_ADDR: '100 81ST AVENUE NORTHEAST', PROP_CITY: 'TESTVILLE', PROP_ZIP: '98000', OCC_CLS: 'Residential', SQFEET: 1600.4 };
const typed = '100 81st Ave NE, Testville, WA 98000';
let ip = 0;

async function call(address: unknown, upstream: Building[] | Response | Error, host = 'branch.jbaroofingwa.pages.dev') {
  const sent: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    sent.push(String(init.body));
    if (upstream instanceof Error) throw upstream;
    return upstream instanceof Response ? upstream : new Response(JSON.stringify({ features: upstream.map((attributes) => ({ attributes })) }));
  }) as typeof fetch;
  try {
    const res = await onRequestPost({ request: new Request(`https://${host}/api/measure`, { method: 'POST', body: JSON.stringify({ address }), headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.1.0.${++ip}` } }) });
    return { status: res.status, body: (await res.json()) as any, sent };
  } finally {
    globalThis.fetch = real;
  }
}

test('parses addresses with and without commas, abbreviations and ZIP', () => {
  assert.deepEqual(parseAddress(typed), { house: '100', street: '100 81ST AVENUE NORTHEAST', city: 'TESTVILLE', zip: '98000' });
  assert.equal(parseAddress('12345 Main St, Testville')?.zip, '', 'a 5-digit house number is not read as a ZIP');
  for (const bad of ['', 'Main Street, Testville', '100 Main St', '100 Main St Apt 4, Testville 98000', '100 Main St #2 98000']) assert.equal(parseAddress(bad), null, bad);
});

test('sends only the house number and ZIP to the building service', async () => {
  const r = await call(typed, [house]);
  assert.deepEqual(r.body, { ok: true, footprintSqft: 1600, address: '100 81ST AVENUE NORTHEAST, TESTVILLE' });
  const where = new URLSearchParams(r.sent[0]).get('where');
  assert.equal(where, "(PROP_ZIP='98000' OR PROP_CITY='TESTVILLE') AND PROP_ADDR LIKE '100 %'");
  assert.equal(buildingQuery({ house: '1', street: '1 A ST', city: "O'BRIEN", zip: '' }).get('where'), "(PROP_CITY='O''BRIEN') AND PROP_ADDR LIKE '1 %'");
});

test('matches only one residential building at exactly that street address', () => {
  const a = parseAddress(typed)!;
  assert.deepEqual(matchBuilding(a, []), { reason: 'not_found' });
  assert.deepEqual(matchBuilding(a, [{ ...house, PROP_ADDR: '100 81ST DRIVE NORTHEAST' }]), { reason: 'not_found' });
  assert.deepEqual(matchBuilding(a, [{ ...house, PROP_ADDR: '100 81ST AVENUE SOUTHEAST' }]), { reason: 'not_found' });
  assert.equal((matchBuilding(a, [house, { ...house, SQFEET: 600 }]) as any).footprintSqft, 1600, 'house plus a small garage: the house');
  assert.deepEqual(matchBuilding(a, [house, { ...house, SQFEET: 1000 }]), { reason: 'multiple' }, 'two similar buildings: no guess');
  const loose = (typed: string, data: string) => 'footprintSqft' in matchBuilding(parseAddress(typed)!, [{ ...house, PROP_ADDR: data }]);
  assert.ok(loose('100 81st NE, Testville 98000', '100 81ST AVENUE NORTHEAST'), 'street type left out');
  assert.ok(loose('100 81st Ave, Testville 98000', '100 81ST AVENUE NORTHEAST'), 'direction left out');
  assert.ok(!loose('100 81st St NE, Testville 98000', '100 81ST AVENUE NORTHEAST'), 'typed type must agree');
  assert.ok(!loose('100 81st Ave SE, Testville 98000', '100 81ST AVENUE NORTHEAST'), 'typed direction must agree');
  assert.deepEqual(matchBuilding(parseAddress('100 81st Ave, Testville 98000')!, [house, { ...house, PROP_ADDR: '100 81ST AVENUE SOUTHEAST' }]), { reason: 'multiple' }, 'two streets fit: no guess');
  assert.ok('footprintSqft' in matchBuilding(a, [{ ...house, PROP_ZIP: '98001' }]), 'filed under a neighbouring ZIP, found by city');
  assert.deepEqual(matchBuilding(a, [{ ...house, OCC_CLS: 'Commercial' }]), { reason: 'not_residential' });
  assert.ok('footprintSqft' in matchBuilding(parseAddress('100 81st Ave NE Testville WA 98000')!, [house]), 'typed without commas');
});

test('adjusts for the selected slope, leaves flat roofs alone, and refuses out-of-range sizes', () => {
  assert.equal(estimateRoofSqft(1600, 'flat', 'steep'), 1600);
  assert.equal(estimateRoofSqft(1600, 'asphalt', 'walkable'), 1700);
  assert.equal(estimateRoofSqft(1600, 'asphalt', 'moderate'), 1900);
  assert.equal(estimateRoofSqft(1600, 'tile', 'steep'), 2150);
  assert.equal(estimateRoofSqft(300, 'flat', 'walkable'), null);
  assert.equal(estimateRoofSqft(5000, 'asphalt', 'steep'), null);
});

test('the estimate goes through the unchanged pricing rules', () => {
  const s = { ...DEFAULT_SELECTION, primary: 'roof' as const, roofType: 'asphalt' as const };
  assert.equal(quote({ ...s, roofSqft: estimateRoofSqft(1600, 'asphalt', 'walkable')! }).total, quote({ ...s, roofSqft: 1700 }).total);
});

test('API: bad input, no match, upstream errors, timeouts and truncated results', async () => {
  assert.equal((await call('just a street', [])).body.reason, 'input');
  assert.equal((await call('just a street', [])).sent.length, 0, 'nothing sent upstream');
  assert.equal((await call('150 81st Ave NE, Testville, WA 98000', [])).body.reason, 'not_found');
  let n = 200; // a fresh address each time, so the server cache is not consulted
  for (const upstream of [new Response('nope', { status: 500 }), new Response('{"error":{"code":400}}'), new Response('{"features":[],"exceededTransferLimit":true}'), new DOMException('timed out', 'TimeoutError')]) {
    const r = await call(`${++n} 81st Ave NE, Testville, WA 98000`, upstream as Response);
    assert.equal(r.status, 502);
    assert.equal(r.body.reason, 'unavailable');
  }
  assert.equal((await call(typed, [house], 'jbaroofpro.com')).status, 403, 'closed on production until pricing is approved');
  const first = await call('300 81st Ave NE, Testville, WA 98000', [{ ...house, PROP_ADDR: '300 81ST AVENUE NORTHEAST' }]);
  const again = await call('300 81ST AVENUE NORTHEAST, testville, wa 98000', new Error('should not be called'));
  assert.deepEqual(again.body, first.body, 'repeat lookup answered from the cache');
  assert.equal(again.sent.length, 0);
});
