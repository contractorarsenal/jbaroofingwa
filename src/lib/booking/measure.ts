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
  PROP_ZIP?: string | null;
  OCC_CLS?: string | null;
  SQFEET?: number | null;
}
/** Outline corners in Web Mercator metres (EPSG:3857), the same projection as the aerial image. */
export type Ring = [number, number][];

export type MatchFailure = 'not_found' | 'multiple' | 'not_residential';

const WORDS: Record<string, string> = {
  ST: 'STREET', STR: 'STREET', AVE: 'AVENUE', AV: 'AVENUE', AVN: 'AVENUE', RD: 'ROAD', DR: 'DRIVE', LN: 'LANE',
  CT: 'COURT', PL: 'PLACE', BLVD: 'BOULEVARD', TER: 'TERRACE', CIR: 'CIRCLE', HWY: 'HIGHWAY', PKWY: 'PARKWAY',
  TRL: 'TRAIL', LP: 'LOOP', WY: 'WAY', SQ: 'SQUARE', PT: 'POINT', CV: 'COVE', XING: 'CROSSING',
  MT: 'MOUNT', N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST',
  NE: 'NORTHEAST', NW: 'NORTHWEST', SE: 'SOUTHEAST', SW: 'SOUTHWEST',
};
const TYPES = new Set(['STREET', 'AVENUE', 'ROAD', 'DRIVE', 'LANE', 'COURT', 'PLACE', 'BOULEVARD', 'TERRACE', 'CIRCLE', 'HIGHWAY', 'PARKWAY', 'TRAIL', 'LOOP', 'WAY', 'SQUARE', 'COVE', 'CROSSING']);
const DIRS = new Set(['NORTH', 'SOUTH', 'EAST', 'WEST', 'NORTHEAST', 'NORTHWEST', 'SOUTHEAST', 'SOUTHWEST']);

/** Applied to both the typed text and the dataset, so abbreviations, case and punctuation compare equal. */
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

/**
 * One request. Only the house number and ZIP and/or city are sent. Searching the
 * typed city as well catches buildings filed under a neighbouring ZIP.
 */
export function buildingQuery(a: ParsedAddress): URLSearchParams {
  const places = [a.zip && `PROP_ZIP='${a.zip}'`, a.city && /^[A-Z][A-Z' -]+$/.test(a.city) && `PROP_CITY='${a.city.replace(/'/g, "''")}'`].filter(Boolean);
  return new URLSearchParams({
    where: `(${places.join(' OR ')}) AND PROP_ADDR LIKE '${a.house} %'`,
    outFields: 'PROP_ADDR,PROP_CITY,PROP_ZIP,OCC_CLS,SQFEET',
    returnGeometry: 'true',
    outSR: '3857',
    geometryPrecision: '1',
    f: 'json',
  });
}

/** Street words split into name, type (Avenue) and direction (Northeast). */
function parts(street: string) {
  const w = street.split(' ');
  return { name: w.filter((x) => !TYPES.has(x) && !DIRS.has(x)).join(' '), types: w.filter((x) => TYPES.has(x)).join(' '), dirs: w.filter((x) => DIRS.has(x)).sort().join(' ') };
}

/**
 * Exact match first. Failing that, the customer may have left out the street type
 * or direction ("1808 McDougall" for "1808 McDougall Avenue"); whatever they did
 * type must still agree, so "81st St" never matches "81st Avenue".
 */
function sameAddress(typed: string, data: string, exact: boolean) {
  if (typed === data) return true;
  if (exact) return false;
  const t = parts(typed), d = parts(data);
  return t.name.includes(' ') && t.name === d.name && (!t.types || t.types === d.types) && (!t.dirs || t.dirs === d.dirs);
}

function find<B extends Building>(a: ParsedAddress, pool: B[]): B[] {
  // Without commas the typed street ends with the city ("1808 McDougall Ave Everett").
  const forms = (b: Building) => [normalize(b.PROP_ADDR ?? ''), `${normalize(b.PROP_ADDR ?? '')} ${normalize(b.PROP_CITY ?? '')}`];
  for (const exact of [true, false]) {
    const hit = pool.filter((b) => forms(b).some((f) => sameAddress(a.street, f, exact)));
    if (hit.length) return hit;
  }
  return [];
}

export function matchBuilding<B extends Building>(a: ParsedAddress, buildings: B[]): { footprintSqft: number; address: string; building: B } | { reason: MatchFailure } {
  // Records in the typed ZIP win; the typed city is the fallback.
  const inZip = buildings.filter((b) => a.zip && b.PROP_ZIP === a.zip);
  const inCity = buildings.filter((b) => a.city && normalize(b.PROP_CITY ?? '') === a.city);
  const found = find(a, inZip).length ? find(a, inZip) : find(a, inCity);
  if (!found.length) return { reason: 'not_found' };
  // Two different street addresses fit what was typed: never pick one.
  if (new Set(found.map((b) => normalize(b.PROP_ADDR ?? ''))).size > 1) return { reason: 'multiple' };
  const homes = found.filter((b) => b.OCC_CLS === 'Residential' && (b.SQFEET ?? 0) > 0).sort((x, y) => y.SQFEET! - x.SQFEET!);
  if (!homes.length) return { reason: found.some((b) => b.OCC_CLS !== 'Residential') ? 'not_residential' : 'not_found' };
  // Several outlines at one address (house plus garage or shed): use the largest only when it is
  // at least twice the next, so it is clearly the house. Otherwise ask for manual entry.
  if (homes.length > 1 && homes[0].SQFEET! < 2 * homes[1].SQFEET!) return { reason: 'multiple' };
  const [b] = homes;
  return { footprintSqft: Math.round(b.SQFEET!), address: `${b.PROP_ADDR}, ${b.PROP_CITY}`, building: b };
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

export const AERIAL_EXPORT_URL = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage';
export const AERIAL_SIZE = { width: 600, height: 400 };

/**
 * Overhead image request centred on the building (public-domain USGS orthoimagery,
 * no key) and the outline as SVG points in that image. Both use Web Mercator, so
 * the outline lands where the building is in the image.
 */
export function aerialView(ring: Ring): { src: string; points: string } {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const { width, height } = AERIAL_SIZE;
  // About 3.5 times the building, and at least ~100 m across at this latitude: the imagery is
  // often 1 m per pixel, so a tighter view only shows bigger blocks.
  const w = Math.max(150, (Math.max(...xs) - Math.min(...xs)) * 3.5, (Math.max(...ys) - Math.min(...ys)) * 3.5 * (width / height));
  const h = (w * height) / width;
  const [x0, y0, x1, y1] = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  const src = `${AERIAL_EXPORT_URL}?${new URLSearchParams({
    bbox: [x0, y0, x1, y1].map((n) => n.toFixed(1)).join(','), bboxSR: '3857', imageSR: '3857',
    size: `${width},${height}`, format: 'jpg', f: 'image',
  })}`;
  const points = ring.map(([x, y]) => `${(((x - x0) / w) * width).toFixed(1)},${(((y1 - y) / h) * height).toFixed(1)}`).join(' ');
  return { src, points };
}
