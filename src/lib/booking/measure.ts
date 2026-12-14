/**
 * Roof-size estimate from a building outline.
 *
 * Source: USA Structures (FEMA / Oak Ridge National Laboratory), CC BY 4.0. It
 * holds building outlines traced from satellite and aerial imagery, each with a
 * street address and ground area. No key, account or billing.
 *
 * An outline is the area seen from above, not the roof surface, and it is not a
 * survey. A building is used only when exactly one matches the typed street
 * address; anything less certain falls back to manual entry.
 */
import { PRICING } from './config.ts';
import type { Pitch, RoofType } from './pricing.ts';

export const BUILDINGS_QUERY_URL =
  'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query';

export interface ParsedAddress {
  house: string;
  /** Normalized "2930 WETMORE AVENUE" (may end with the city if typed without commas). */
  street: string;
  city: string;
  zip: string;
}

export interface Building {
  PROP_ADDR?: string | null;
  PROP_CITY?: string | null;
  OCC_CLS?: string | null;
  SQFEET?: number | null;
}

export type MatchFailure = 'not_found' | 'multiple' | 'not_residential';

const WORDS: Record<string, string> = {
  ST: 'STREET', AVE: 'AVENUE', AV: 'AVENUE', RD: 'ROAD', DR: 'DRIVE', LN: 'LANE', CT: 'COURT', PL: 'PLACE',
  BLVD: 'BOULEVARD', TER: 'TERRACE', CIR: 'CIRCLE', HWY: 'HIGHWAY', PKWY: 'PARKWAY', TRL: 'TRAIL', LP: 'LOOP',
  MT: 'MOUNT', N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST',
  NE: 'NORTHEAST', NW: 'NORTHWEST', SE: 'SOUTHEAST', SW: 'SOUTHWEST',
};

/** Applied to both the typed text and the dataset, so abbreviations compare equal. */
export const normalize = (text: string) =>
  text.toUpperCase().replace(/[.,]/g, ' ').replace(/[^A-Z0-9' -]/g, ' ').split(/\s+/).filter(Boolean).map((w) => WORDS[w] ?? w).join(' ');

/** Returns null when there is no house number, street, and ZIP or city to search with. */
export function parseAddress(input: string): ParsedAddress | null {
  let text = input.trim().slice(0, 160);
  // Units cannot be matched to one roof, so they go to manual entry.
  if (/#|\b(apt|apartment|unit|suite|ste)\b/i.test(text)) return null;
  const zips = [...text.matchAll(/\b(\d{5})(?:-\d{4})?\b/g)].filter((m) => m.index! > 0);
  const zip = zips.at(-1)?.[1] ?? '';
  if (zip) text = text.slice(0, zips.at(-1)!.index) + text.slice(zips.at(-1)!.index! + zips.at(-1)![0].length);
  text = text.replace(/[\s,]*\b(wa|washington)\b\.?[\s,]*$/i, '').replace(/[\s,]+$/, '');
  const [first = '', ...rest] = text.split(',');
  const street = normalize(first);
  const city = normalize(rest.join(' '));
  const house = street.match(/^(\d{1,6}) \S/)?.[1];
  if (!house || (!zip && !/^[A-Z][A-Z' -]+$/.test(city))) return null;
  return { house, street, city, zip };
}

/** Only the house number and ZIP (or city) are sent to the building service. */
export function buildingQuery(a: ParsedAddress): URLSearchParams {
  const place = a.zip ? `PROP_ZIP='${a.zip}'` : `PROP_CITY='${a.city.replace(/'/g, "''")}'`;
  return new URLSearchParams({
    where: `${place} AND PROP_ADDR LIKE '${a.house} %'`,
    outFields: 'PROP_ADDR,PROP_CITY,OCC_CLS,SQFEET',
    returnGeometry: 'false',
    f: 'json',
  });
}

export function matchBuilding(a: ParsedAddress, buildings: Building[]): { footprintSqft: number; address: string } | { reason: MatchFailure } {
  const found = buildings.filter((b) => {
    const addr = normalize(b.PROP_ADDR ?? '');
    return addr === a.street || (!!a.zip && a.street === `${addr} ${normalize(b.PROP_CITY ?? '')}`);
  });
  if (!found.length) return { reason: 'not_found' };
  // A ZIP search has one address per street; a city search could span two ZIPs. Either way, never pick.
  if (found.length > 1) return { reason: 'multiple' };
  const [b] = found;
  if (b.OCC_CLS !== 'Residential') return { reason: 'not_residential' };
  if (!b.SQFEET || b.SQFEET <= 0) return { reason: 'not_found' };
  return { footprintSqft: Math.round(b.SQFEET), address: `${b.PROP_ADDR}, ${b.PROP_CITY}` };
}

/** Rise per 12 of run at the middle of each pitch choice shown on the page. */
const RISE: Record<Pitch, number> = { walkable: 4.5, moderate: 8, steep: 11 };

/**
 * Outline area adjusted for the slope the customer has selected, to the nearest
 * 50 sq ft. Null when it falls outside the online size range.
 */
export function estimateRoofSqft(footprintSqft: number, roofType: RoofType, pitch: Pitch): number | null {
  const slope = roofType === 'flat' ? 1 : Math.hypot(1, RISE[pitch] / 12);
  const { min, max, step } = PRICING.limits.roofSqft;
  const sqft = Math.round((footprintSqft * slope) / step) * step;
  return sqft >= min && sqft <= max ? sqft : null;
}
