import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SELECTION as D, quote, type Selection } from '../../src/lib/booking/pricing.ts';

const sel = (o: Partial<Selection>): Selection => ({ ...D, ...o });
const total = (o: Partial<Selection>) => quote(sel(o)).total;

test('reproduces every price seen in the reference recording', () => {
  const roof = (o: Partial<Selection>) => total({ primary: 'roof', roofType: 'flat', ...o });
  assert.equal(roof({}), 535);
  assert.equal(roof({ roofType: 'asphalt' }), 580);
  assert.equal(roof({ roofType: 'tile' }), 665);
  assert.equal(roof({ stories: 1 }), 465);
  assert.equal(roof({ stories: 1, roofSqft: 3550 }), 825);
  assert.equal(roof({ stories: 1, roofSqft: 5150 }), 1200);
  assert.equal(roof({ stories: 1, roofSqft: 6000 }), 1400);
  assert.equal(roof({ stories: 1, roofSqft: 6000, moss: 'heavy' }), 2100);
  assert.equal(roof({ roofSqft: 6000, moss: 'heavy' }), 2415);
});

test('final bundle from the recording: $3,820 with $485 and $210 off', () => {
  const q = quote(sel({ primary: 'roof', roofType: 'flat', roofSqft: 6000, moss: 'heavy', program: 'annual', addGuards: true, guardType: 'aluminum', gutterFeet: 280 }));
  assert.deepEqual(q.discounts.map((d) => d.amount), [485, 210]);
  assert.equal(q.total, 3820);
  assert.equal(q.perVisit, 1930);
});

test('guards on 1 story match the recording', () => {
  assert.equal(total({ primary: 'guards', stories: 1, guardType: 'aluminum' }), 1160);
  assert.equal(total({ primary: 'guards', stories: 1 }), 1695);
});

test('gutter cleaning is never charged twice', () => {
  for (const o of [{ addGuards: true }, { addRoof: true, roofType: 'flat' as const }]) {
    const q = quote(sel({ primary: 'gutter', ...o }));
    assert.equal(q.lines.find((l) => l.id === 'gutter')?.amount, 0);
  }
  assert.equal(quote(sel({ primary: 'roof', roofType: 'flat', addGuards: true })).lines.some((l) => l.id === 'gutter'), false);
});

test('recurring plans, minimums, pitch and manual jobs', () => {
  assert.ok(total({ primary: 'gutter', frequency: 'semiannual' }) < total({ primary: 'gutter' }));
  assert.equal(total({ primary: 'gutter', gutterFeet: 50 }), 150);
  assert.ok(total({ primary: 'roof', roofType: 'asphalt', pitch: 'steep' }) > 580);
  assert.equal(total({ primary: 'roof', roofType: 'flat', pitch: 'steep' }), 535);
  const q = quote(sel({ primary: 'roof', roofType: 'flat', stories: 3 }));
  assert.equal(q.manual, true);
  assert.equal(q.total, 0);
  assert.equal(quote(sel({ primary: 'roof' })).complete, false);
});
