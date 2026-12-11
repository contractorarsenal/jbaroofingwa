/**
 * Instant Book pricing configuration: the ONLY place prices, discounts,
 * limits and program terms live. The page and the /api/book function both
 * import this file, so the server recalculates with the same numbers.
 *
 * NOTHING HERE IS APPROVED BY JBA YET. Each value is tagged:
 *   [ref]  read from the reference application recording (2026-12-10)
 *   [demo] not visible in the reference; assumed so staging can be tested
 *
 * Set `approved: true` only after JBA signs off every value in writing.
 * Until then production builds show "not open yet" and the API refuses
 * requests from non-preview hosts.
 */
export const PRICING = {
  version: '2026-12-10-reference-draft',
  approved: false as boolean,

  /** Roof cleaning, dollars per sq ft, 1 story, moderate moss, walkable pitch. [ref] */
  roofRatePerSqft: { flat: 0.7 / 3, asphalt: 0.76 / 3, tile: 0.29 },
  /** Moss / debris multiplier. moderate and heavy [ref], light [demo]. */
  mossMultiplier: { light: 0.85, moderate: 1, heavy: 1.5 },
  /** Pitch multiplier (never applied to flat roofs). walkable [ref], others [demo]. */
  pitchMultiplier: { walkable: 1, moderate: 1.2, steep: 1.4 },
  /** 2-story multiplier on roof cleaning. [ref] */
  roofStoryMultiplier: { 1: 1, 2: 1.15 },

  /** Standalone gutter cleaning, dollars per linear foot. [demo] */
  gutterRatePerFoot: { 1: 1.25, 2: 1.45 },
  /** Per-visit discount for recurring gutter plans. [ref] */
  gutterPlanDiscount: { once: 0, yearly: 0.05, semiannual: 0.15 },

  /** Gutter guards installed, dollars per linear foot. */
  guardRatePerFoot: {
    mesh: { 1: 10.6, 2: 10.95 }, // 1 story [ref], 2 story [demo]
    aluminum: { 1: 7.25, 2: 7.5 }, // [ref]
  },

  /** Discount on the ADDED item when two services are combined. [ref] */
  bundleDiscount: 0.1,

  roofProgram: {
    /** Off today's roof cleaning when joining. [ref] */
    todayDiscount: 0.2,
    /** Per-visit discount off the one-time roof price. annual [ref], springFall [demo]. */
    visitDiscount: { annual: 0.2, springFall: 0.3 },
  },

  /** Minimum charge per service line. [demo] */
  minimumCharge: { roof: 250, gutter: 150, guards: 400 },

  limits: {
    roofSqft: { min: 500, max: 6000, step: 50, default: 2000 },
    gutterFeet: { min: 50, max: 400, step: 5, default: 160 },
  },

  booking: {
    /** [ref] shows only the morning window; the other two are [demo]. */
    arrivalWindows: ['Morning (8–11 am)', 'Midday (11 am–2 pm)', 'Afternoon (2–5 pm)'],
    /** Earliest and latest preferred date, in days from today. [demo] */
    minDaysAhead: 1,
    maxDaysAhead: 90,
    /** Dates that cannot be requested (YYYY-MM-DD). [demo] */
    blockedDates: ['2026-12-25', '2027-01-01'],
  },
  /**
   * Web3Forms delivery. The access key is a public, browser-side key by design (the
   * same model as the site's other forms). Web3Forms' docs reserve server-side calls
   * and file attachments for paid plans, so the browser submits and /api/book prepares
   * the validated fields. Where the key delivers is set in the Web3Forms dashboard.
   */
  delivery: {
    endpoint: 'https://api.web3forms.com/submit',
    accessKey: '182066d1-996d-49a9-a21c-ed06d03aeea6',
  },
};
