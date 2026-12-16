/**
 * King and Snohomish county cities plus the Skagit cities JBA has confirmed (see global.yaml
 * structuredServiceAreas). Bothell straddles two counties and is listed once.
 */
export const SERVICE_AREAS: { county: string; cities: string[] }[] = [
  { county: 'Snohomish County', cities: ['Arlington', 'Bothell', 'Brier', 'Darrington', 'Edmonds', 'Everett', 'Gold Bar', 'Granite Falls', 'Index', 'Lake Stevens', 'Lynnwood', 'Marysville', 'Mill Creek', 'Monroe', 'Mountlake Terrace', 'Mukilteo', 'Snohomish', 'Stanwood', 'Sultan', 'Woodway'] },
  { county: 'North King County', cities: ['Carnation', 'Duvall', 'Kenmore', 'Kirkland', 'Lake Forest Park', 'Redmond', 'Sammamish', 'Shoreline', 'Woodinville'] },
  { county: 'Skagit County', cities: ['Anacortes', 'Burlington', 'Mount Vernon', 'Sedro-Woolley'] },
];

/** True when the typed address names a listed city. A miss only flags the request for review. */
export function addressInServiceArea(address: string): boolean {
  // Drop the street part so "100 Everett Ave, Tacoma" is not read as Everett.
  const parts = address.split(',');
  const locality = (parts.length > 1 ? parts.slice(1).join(' ') : address).toLowerCase();
  return SERVICE_AREAS.some((a) =>
    a.cities.some((c) => new RegExp(`\\b${c.toLowerCase().replace('-', '[- ]')}\\b`).test(locality))
  );
}
