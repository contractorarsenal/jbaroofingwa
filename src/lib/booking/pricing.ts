/** Pure pricing engine. No DOM, no network. Shared by the page and /api/book. */
import { PRICING } from './config.ts';

export type Service = 'roof' | 'gutter' | 'guards';
export type RoofType = 'flat' | 'asphalt' | 'tile';
export type Moss = 'light' | 'moderate' | 'heavy';
export type Pitch = 'walkable' | 'moderate' | 'steep';
export type Stories = 1 | 2 | 3;
export type Frequency = 'once' | 'yearly' | 'semiannual';
export type Program = 'once' | 'annual' | 'springFall';
export type Guard = 'mesh' | 'aluminum';

export interface Selection {
  /** Service picked on step 1. */
  primary: Service | null;
  /** Added from the upsell step. */
  addRoof: boolean;
  addGuards: boolean;
  roofType: RoofType | null;
  roofSqft: number;
  moss: Moss;
  pitch: Pitch;
  stories: Stories;
  program: Program;
  gutterFeet: number;
  frequency: Frequency;
  guardType: Guard;
}

export interface Line { id: string; label: string; amount: number }

export interface Quote {
  /** True for jobs JBA quotes by phone (3 stories). No price is produced. */
  manual: boolean;
  /** True once every selected service has what it needs to be priced. */
  complete: boolean;
  lines: Line[];
  discounts: Line[];
  subtotal: number;
  total: number;
  included: string[];
  notes: string[];
  /** Price per future visit when a program or plan is selected. */
  perVisit: number | null;
}

export const DEFAULT_SELECTION: Selection = {
  primary: null,
  addRoof: false,
  addGuards: false,
  roofType: null,
  roofSqft: PRICING.limits.roofSqft.default,
  moss: 'moderate',
  pitch: 'walkable',
  stories: 2,
  program: 'once',
  gutterFeet: PRICING.limits.gutterFeet.default,
  frequency: 'once',
  guardType: 'mesh',
};

export const ROOF_LABEL: Record<RoofType, string> = {
  flat: 'Flat roof',
  asphalt: 'Asphalt / Composition',
  tile: 'Slate & Tile',
};
export const GUARD_LABEL: Record<Guard, string> = {
  mesh: 'Stainless micro-mesh guards',
  aluminum: 'Aluminum screen guards',
};

export const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const floor5 = (n: number) => Math.floor((n + 1e-6) / 5) * 5;
const round5 = (n: number) => Math.round((n + 1e-6) / 5) * 5;

export const hasRoof = (s: Selection) => s.primary === 'roof' || s.addRoof;
export const hasGuards = (s: Selection) => s.primary === 'guards' || s.addGuards;
export const hasGutterCleaning = (s: Selection) => s.primary === 'gutter';

export function roofPrice(s: Selection, type: RoofType): number {
  const stories = s.stories === 1 ? 1 : 2;
  const raw =
    s.roofSqft *
    PRICING.roofRatePerSqft[type] *
    PRICING.mossMultiplier[s.moss] *
    (type === 'flat' ? 1 : PRICING.pitchMultiplier[s.pitch]) *
    PRICING.roofStoryMultiplier[stories];
  return Math.max(PRICING.minimumCharge.roof, floor5(raw));
}

export function quote(s: Selection): Quote {
  const q: Quote = { manual: false, complete: false, lines: [], discounts: [], subtotal: 0, total: 0, included: [], notes: [], perVisit: null };
  if (!s.primary) return q;
  if (s.stories === 3) {
    q.manual = true;
    q.notes.push('3-story homes are quoted by phone: (206) 474-5996.');
    return q;
  }
  const stories = s.stories as 1 | 2;
  const roof = hasRoof(s);
  const guards = hasGuards(s);
  let missing = false;

  if (roof) {
    if (!s.roofType) missing = true;
    else {
      const price = roofPrice(s, s.roofType);
      const detail = [
        ROOF_LABEL[s.roofType],
        `${s.roofSqft.toLocaleString('en-US')} sq ft`,
        ...(s.roofType === 'flat' ? [] : [`${s.pitch} pitch`]),
        `${s.moss} moss`,
        ...(s.roofType === 'asphalt' ? ['anti-moss treatment included'] : []),
      ].join(', ');
      q.lines.push({ id: 'roof', label: `Roof cleaning · ${detail}`, amount: price });
      q.included.push(
        'Roof: moss removed',
        'Gutters and downspouts cleaned inside and out (included)',
        'Roof check: a roofer looks it over and tells you about any damage or problem spots'
      );
      if (s.roofType === 'asphalt') q.included.push('Long-lasting anti-moss treatment');

      if (s.program !== 'once') {
        const save = round5(price * PRICING.roofProgram.todayDiscount);
        const visit = price - round5(price * PRICING.roofProgram.visitDiscount[s.program]);
        const name = s.program === 'annual' ? 'Annual Care' : 'Spring + Fall';
        q.discounts.push({ id: 'program', label: `Roof Program member rate (${PRICING.roofProgram.todayDiscount * 100}% off today)`, amount: save });
        q.perVisit = visit;
        q.included.push('Roof Program: rate locked 3 years, priority scheduling, 10% off other JBA services', 'Roof inspected with photos at every visit');
        q.notes.push(
          `${name} program: we come back ${s.program === 'annual' ? 'once' : 'twice'} a year at ${money(visit)} per visit.`,
          `Rate locked for 3 years. Card on file, charged only 24 hours before each visit. Cancel anytime; if you cancel before your first program year is done, today's ${money(save)} savings is charged back once.`
        );
      }
      // Roof added to a guards or gutter job: the added item gets the bundle rate.
      if (s.addRoof && s.primary !== 'roof') {
        const base = price - (q.discounts.find((d) => d.id === 'program')?.amount ?? 0);
        q.discounts.push({ id: 'bundle-roof', label: `Bundle: ${PRICING.bundleDiscount * 100}% off roof cleaning`, amount: round5(base * PRICING.bundleDiscount) });
      }
    }
  }

  if (hasGutterCleaning(s)) {
    const full = Math.max(PRICING.minimumCharge.gutter, floor5(s.gutterFeet * PRICING.gutterRatePerFoot[stories]));
    const off = PRICING.gutterPlanDiscount[s.frequency];
    const save = round5(full * off);
    // Roof cleaning and guard installation both include a gutter cleaning, so
    // today's cleaning is never charged a second time alongside either one.
    const coveredBy = roof ? 'roof cleaning' : guards ? 'guard installation' : null;
    if (!coveredBy) {
      q.lines.push({ id: 'gutter', label: `Gutter & downspout cleaning · ${s.gutterFeet} ft`, amount: full });
      if (save) q.discounts.push({ id: 'plan', label: `${s.frequency === 'yearly' ? 'Yearly' : 'Every 6 months'} plan (${off * 100}% off)`, amount: save });
      q.included.push('Gutters cleaned inside and out', 'Downspouts flushed');
    } else {
      q.lines.push({ id: 'gutter', label: `Gutter & downspout cleaning · included with ${coveredBy}`, amount: 0 });
    }
    if (s.frequency !== 'once') {
      q.perVisit = full - save;
      q.notes.push(`Gutter plan: ${s.frequency === 'yearly' ? 'once a year' : 'every 6 months'} at ${money(full - save)} per visit. Cancel anytime.`);
    }
  }

  if (guards) {
    const price = Math.max(PRICING.minimumCharge.guards, floor5(s.gutterFeet * PRICING.guardRatePerFoot[s.guardType][stories]));
    q.lines.push({ id: 'guards', label: `${GUARD_LABEL[s.guardType]} · ${s.gutterFeet} ft`, amount: price });
    q.included.push('Gutter guards installed');
    if (!hasGutterCleaning(s) || roof) q.included.push('Gutters and downspouts cleaned inside and out before install');
    if (s.addGuards && s.primary === 'roof') {
      q.discounts.push({ id: 'bundle-guards', label: `Bundle: ${PRICING.bundleDiscount * 100}% off gutter guards`, amount: round5(price * PRICING.bundleDiscount) });
    }
  }

  q.subtotal = q.lines.reduce((t, l) => t + l.amount, 0);
  q.total = q.subtotal - q.discounts.reduce((t, l) => t + l.amount, 0);
  q.complete = !missing && q.lines.length > 0;
  return q;
}
