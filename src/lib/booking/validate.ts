/** Request validation shared by the page and /api/book. */
import { PRICING } from './config.ts';
import { DEFAULT_SELECTION, quote, type Quote, type Selection } from './pricing.ts';

export interface Contact { firstName: string; lastName: string; email: string; phone: string; consent: boolean }
export interface Schedule { date: string; window: string; address: string; notes: string }
export interface BookingPayload {
  selection: Selection;
  contact: Contact;
  schedule: Schedule;
  /** Total the customer was shown; the server rejects a mismatch. */
  clientTotal: number | null;
  idempotencyKey: string;
}
export type Errors = Record<string, string>;

export function validateContact(c: Contact): Errors {
  const e: Errors = {};
  if (!c.firstName.trim() || c.firstName.length > 60) e.firstName = 'Enter your first name.';
  if (!c.lastName.trim() || c.lastName.length > 60) e.lastName = 'Enter your last name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim()) || c.email.length > 120) e.email = 'Enter a valid email address.';
  const digits = c.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (digits.length !== 10) e.phone = 'Enter a 10-digit phone number.';
  if (c.consent !== true) e.consent = 'Please check the box so we can contact you about this quote.';
  return e;
}

export function dateBounds(today: Date): { min: string; max: string } {
  const add = (days: number) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  return { min: add(PRICING.booking.minDaysAhead), max: add(PRICING.booking.maxDaysAhead) };
}

/** Today's date in JBA's time zone, so "tomorrow" means tomorrow in Washington. */
export function pacificToday(now = new Date()): Date {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);
  return new Date(`${iso}T12:00:00Z`);
}

export function validateSchedule(s: Schedule, today = pacificToday()): Errors {
  const e: Errors = {};
  const { min, max } = dateBounds(today);
  const parsed = new Date(`${s.date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== s.date) e.date = 'Pick a preferred date.';
  else if (s.date < min || s.date > max) e.date = `Pick a date between ${min} and ${max}.`;
  else if (PRICING.booking.blockedDates.includes(s.date)) e.date = "We can't take requests for that date. Pick another.";
  if (!PRICING.booking.arrivalWindows.includes(s.window)) e.window = 'Pick an arrival window.';
  if (s.address.trim().length < 8 || s.address.length > 200) e.address = 'Enter the street address and city.';
  if (s.notes.length > 1000) e.notes = 'Keep notes under 1,000 characters.';
  return e;
}

const ENUMS: Record<string, readonly unknown[]> = {
  primary: ['roof', 'gutter', 'guards'],
  roofType: ['flat', 'asphalt', 'tile', null],
  moss: ['light', 'moderate', 'heavy'],
  pitch: ['walkable', 'moderate', 'steep'],
  stories: [1, 2, 3],
  program: ['once', 'annual', 'springFall'],
  frequency: ['once', 'yearly', 'semiannual'],
  guardType: ['mesh', 'aluminum'],
};

/** Rejects anything outside the allowed choices; returns only known keys. */
export function parseSelection(raw: unknown): Selection | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out = { ...DEFAULT_SELECTION } as unknown as Record<string, unknown>;
  for (const [key, allowed] of Object.entries(ENUMS)) {
    if (!allowed.includes(r[key])) return null;
    out[key] = r[key];
  }
  for (const key of ['addRoof', 'addGuards']) {
    if (typeof r[key] !== 'boolean') return null;
    out[key] = r[key];
  }
  for (const [key, lim] of [['roofSqft', PRICING.limits.roofSqft], ['gutterFeet', PRICING.limits.gutterFeet]] as const) {
    const n = r[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < lim.min || n > lim.max) return null;
    out[key] = n;
  }
  const sel = out as unknown as Selection;
  // An add-on that duplicates the primary service is not a valid request.
  if ((sel.primary === 'roof' && sel.addRoof) || (sel.primary === 'guards' && sel.addGuards)) return null;
  return sel;
}

export function requestQuote(selection: Selection): { quote: Quote; kind: 'booking_request' | 'quote_request' } {
  const q = quote(selection);
  return { quote: q, kind: q.manual ? 'quote_request' : 'booking_request' };
}
