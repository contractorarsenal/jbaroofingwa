/**
 * Builds the email fields for a booking request. Runs on the server, from the
 * server's own pricing result, so the email never repeats a browser-supplied price.
 */
import { PRICING } from './config.ts';
import { GUARD_LABEL, ROOF_LABEL, hasGuards, hasGutterCleaning, hasRoof, money, type Quote, type Selection } from './pricing.ts';
import type { Contact, Schedule } from './validate.ts';

const PROGRAM_LABEL = { once: 'One-time cleaning', annual: 'Roof Program: every year', springFall: 'Roof Program: spring and fall' } as const;
const FREQUENCY_LABEL = { once: 'One time', yearly: 'Yearly plan', semiannual: 'Every 6 months' } as const;
const MOSS_LABEL = { light: 'Light', moderate: 'Moderate', heavy: 'Heavy' } as const;
const PITCH_LABEL = { walkable: 'Walkable', moderate: 'Moderate slope', steep: 'Steep' } as const;

/** Stable 6-character reference, so a retried request keeps the same number. */
export async function referenceFor(key: string, now = new Date()): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = [...digest.slice(0, 6)].map((b) => alphabet[b % alphabet.length]).join('');
  return `JBA-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${code}`;
}

export interface LeadInput {
  reference: string;
  kind: 'booking_request' | 'quote_request';
  selection: Selection;
  quote: Quote;
  contact: Contact;
  schedule: Schedule;
  serviceAreaReview: boolean;
  /** True on staging previews, so test emails are obvious in the inbox. */
  preview: boolean;
  sizeFromOutline?: boolean;
}

export function buildLead(i: LeadInput): Record<string, string> {
  const { selection: s, quote: q, contact: c, schedule: sc } = i;
  const manual = q.manual;
  const services: string[] = [];
  if (hasRoof(s)) services.push('Roof cleaning & moss removal');
  if (hasGutterCleaning(s) || (!manual && q.lines.some((l) => l.id === 'gutter'))) services.push('Gutter & downspout cleaning');
  if (hasGuards(s)) services.push(`Gutter guards (${s.guardType ? GUARD_LABEL[s.guardType] : ''})`);

  const roof = hasRoof(s)
    ? [`Roof type: ${s.roofType ? ROOF_LABEL[s.roofType] : 'not chosen'}`, `Roof size: ${s.roofSqft} sq ft`, `Stories: ${s.stories}`, `Moss: ${MOSS_LABEL[s.moss]}`, `Pitch: ${PITCH_LABEL[s.pitch]}`, `Program: ${PROGRAM_LABEL[s.program]}`]
    : [];
  const gutter = hasGuards(s) || hasGutterCleaning(s) || q.lines.some((l) => l.id === 'gutter')
    ? [`Gutter length: ${s.gutterFeet} ft`, ...(hasGutterCleaning(s) ? [`Gutter plan: ${FREQUENCY_LABEL[s.frequency]}`] : []), ...(hasGuards(s) ? [`Guard material: ${GUARD_LABEL[s.guardType]}`] : [])]
    : [];
  const addOns = [s.addRoof ? 'Roof cleaning (added)' : '', s.addGuards ? 'Gutter guards (added)' : ''].filter(Boolean);

  const lines = manual
    ? 'No price was produced. 3-story homes are quoted by JBA.'
    : [...q.lines.map((l) => `${l.label}: ${money(l.amount)}`), ...q.discounts.map((d) => `${d.label}: -${money(d.amount)}`), `TOTAL: ${money(q.total)}`].join('\n');

  const fullName = `${c.firstName} ${c.lastName}`.trim();
  const tag = `${i.preview ? '[STAGING TEST] ' : ''}${manual ? 'Quote request' : 'Booking request'}`;
  const pricingStatus = PRICING.approved ? 'Approved pricing' : 'DEMONSTRATION pricing, not approved by JBA';

  return {
    subject: `${tag} ${i.reference}: ${fullName}${manual ? '' : `, ${money(q.total)}`}`,
    from_name: 'JBA Instant Book',
    botcheck: '',
    name: fullName,
    email: c.email,
    replyto: c.email,
    phone: c.phone,
    'Reference': i.reference,
    'Request type': manual ? 'Quote request (3-story, JBA to price)' : 'Booking request (NOT confirmed, JBA must confirm availability)',
    'Environment': i.preview ? 'Staging preview (test, not a real customer)' : 'Production',
    'Pricing status': pricingStatus,
    'Pricing version': PRICING.version,
    'Services': services.join('; ') || 'None',
    'Main service chosen': s.primary ?? 'none',
    'Add-ons': addOns.join('; ') || 'None',
    'Roof details': roof.join('\n') || 'Not requested',
    'Gutter details': gutter.join('\n') || 'Not requested',
    ...(hasRoof(s) ? { 'Roof size source': i.sizeFromOutline ? 'Estimated from a satellite-derived building outline, not measured. Confirm before quoting.' : 'Customer entry or form default' } : {}),
    'Itemized price': lines,
    'Estimated total': manual ? 'To be quoted by JBA' : money(q.total),
    'Preferred date': sc.date,
    'Arrival window': sc.window,
    'Service address': sc.address,
    'Address outside listed cities': i.serviceAreaReview ? 'YES: confirm coverage before booking' : 'No',
    'Customer notes': sc.notes || 'None',
    'Contact consent': 'Customer agreed to be emailed and texted about this quote',
  };
}
