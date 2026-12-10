/** City list shown by the reference app. NOT yet reconciled with JBA's confirmed coverage. */
export const SERVICE_AREAS: { county: string; cities: string[] }[] = [
  { county: 'Snohomish County', cities: ['Arlington', 'Bothell', 'Brier', 'Darrington', 'Edmonds', 'Everett', 'Gold Bar', 'Granite Falls', 'Index', 'Lake Stevens', 'Lynnwood', 'Marysville', 'Mill Creek', 'Monroe', 'Mountlake Terrace', 'Mukilteo', 'Snohomish', 'Stanwood', 'Sultan', 'Woodway'] },
  { county: 'North King County', cities: ['Shoreline', 'Lake Forest Park', 'Kenmore', 'Bothell', 'Woodinville', 'Kirkland', 'Redmond', 'Duvall', 'Carnation', 'Sammamish'] },
  { county: 'Skagit County', cities: ['Anacortes', 'Burlington', 'Mount Vernon', 'Sedro-Woolley', 'La Conner', 'Concrete', 'Lyman', 'Hamilton'] },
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
