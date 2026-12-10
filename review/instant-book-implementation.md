# Instant Book: implementation record

Status: **staging only.** Not merged, not linked from the production site, pricing not approved.
Branch `feat/instant-book`. Route `/book/`. Date: 2026-12-10.

## Reference

The original app link could not be opened (page not found / access denied). The build follows two things supplied by the project owner: a 2 minute 26 second screen recording of the app, and a Markdown export of its text. Neither is committed.

The recording does not show every state. Unseen states follow the text export or the brief, and are listed under "Differences".

## Design requirements met

Black, charcoal, gold and white; bear logo; condensed headlines (Saira Condensed, new dependency) with Inter body text; image service cards with gold selected borders and hover lift; five-segment progress bar; sticky price card on desktop and bottom price bar on mobile; interactive before/after slider; review grid; FAQ accordion; city search.

## Client demo cleanup (2026-12-10)

The earlier refinement added interface elements. At the project owner's request the page went back to the simpler original presentation, with more space.

**Removed:** review carousel (arrows, pause, auto-advance, edge fades), scrolling badge row, check marks on selected cards, − / + buttons, divider lines between questions, price pulse and reveal animations, the "See breakdown" label.

**Kept:** touch-safe before/after slider, range notice, errors under their fields, 44px tap targets, loading spinner, bottom price bar that hides while typing.

**Layout:** one spacing scale (16 within a question, 24 between related blocks, 48 between questions, 96 between page sections; smaller on phones). Reviews are a 3 × 2 grid with "Show all 11 reviews" (2 columns on tablets, one-card swipe on phones). Service areas are three county cards with alphabetised two-column lists.

**Fixed:** the city search did nothing before this change.

### Reviews and claims (checked 2026-12-10)

| Item | Source | Shown |
|---|---|---|
| 11 testimonials | Published on jbaroofpro.com (`src/content/reviews`, `reviewSource: google`), site wording | Yes, labelled "Google review" |
| 39 other quotes from the sample app | Not established | Removed |
| Google 5.0, 111 reviews | JBA's Google profile, viewed live | Yes, dated. The main site still records 101 |
| Thumbtack 4.9, 465 reviews, Licensed | Public Thumbtack page | Yes |
| 576 combined | 111 + 465 | Yes |
| GAF Master Elite | Main site settings (client-supplied profile) | Yes, static badge |
| Google Guaranteed | None found | Removed |
| Top Pro | Thumbtack lists 2022 to 2025, nothing for 2026 | Removed |
| 100% satisfaction seal | None found | Removed |

"Trained in roof-safe cleaning", the program terms and the common questions still come from the sample app and need JBA's approval.

### Service areas

Cities are listed once (Bothell under Snohomish). La Conner, Concrete, Lyman and Hamilton were removed as unconfirmed. Bellingham is confirmed on the main site but was never on this page, so it was not added.

### Attribution

No Contractor Arsenal badge, credit or link on `/book/`.

### Images

| Images (current size) | Origin | To replace |
|---|---|---|
| `svc-roof`, `svc-gutter`, `svc-guards` (350×262) | Cropped from the recording | `img/svc-*.jpg` |
| `roof-flat`, `roof-asphalt`, `roof-tile` (186×138) | Cropped from the recording | `img/roof-*.jpg` |
| `pitch-*` (192×122), `moss-*` (192×190) | Cropped from the recording | Originals |
| `ba-asphalt-*`, `ba-tile-*`, `ba-flat-*` (about 450×244) | Cropped from the recording; flat is the weakest | Originals |
| `guards-mesh`, `guards-screen` (about 560×350) | Cropped from the recording | `img/guards-mesh.jpg` and the screen image |
| `logo-bear.png`, `badge-gaf` | Supplied logo; main site badge | Authentic |
| Hero | JBA project photo | Authentic |
| Gutter before/after | **Missing** | `img/gutter-before.jpg`, `img/gutter-after.jpg`; page shows one photo, no slider |

The `img/` originals belong to the sample app, which could not be opened here. Whoever owns it can download them. The cropped pictures appear to be illustrations rather than JBA job photos and must not be presented as customer results; confirm their origin and rights before launch.

## Files

| Path | Purpose |
|---|---|
| `src/pages/book/index.astro` | Page. Standalone: does not use `BaseLayout`, so no analytics or tag scripts load |
| `src/styles/book.css` | Styles, scoped to this page |
| `src/lib/booking/config.ts` | All rates, discounts, limits, dates and windows |
| `src/lib/booking/pricing.ts` | Pricing engine, used by page and server |
| `src/lib/booking/validate.ts` | Shared validation |
| `src/lib/booking/client.ts` | Browser controller |
| `src/lib/booking/areas.ts`, `faq.json` | City list and common questions |
| `functions/api/book.ts` | Server intake |
| `public/images/book/` | Images recovered from the recording |
| `tests/booking/` | `npm run test:booking` |
| `tests/browser/` | `npm run build && npm run test:booking:browser` (needs Chrome) |
| `astro.config.mjs` | `/book/` left out of the sitemap |

## Flow

Service, details, add-ons, contact, date and request, result. State is held in memory only: nothing goes in the URL, browser storage or analytics. A refresh starts over. Browser Back moves one step.

## Pricing rules

Roof price = square feet × material rate × moss × pitch (not flat roofs) × stories, rounded down to $5. Discounts round to the nearest $5. Gutter cleaning is never charged alongside roof cleaning or guard installation, which both include it. 3-story homes get no price and go to phone or a quote request. All figures and their status are in `instant-book-pricing-approval.md`. The engine reproduces every price visible in the recording, including the $3,820 bundle.

## Server and delivery

`POST /api/book` checks origin, content type, size, a honeypot, a rate limit, every choice and field, the date, and photos (up to 6, 6 MB, checked by file signature). It recalculates the price and rejects a mismatch. It logs no customer data.

| State | Behaviour |
|---|---|
| No store bound (current staging) | **Test mode.** Validated, then discarded. Page says nothing was sent and nothing was booked |
| `BOOKING_KV` bound | Stored for 90 days with a reference; success only after the write succeeds |
| Not a preview host while pricing is unapproved | Refused |
| Production build while pricing is unapproved | Page shows "not open yet" and the phone number |

**No notification of any kind is sent.** Storage alone would not tell JBA a request arrived.

Why not Web3Forms alone: it posts straight from the browser, so the server cannot re-check the price or the request. Recommended for launch: this function, plus storage, plus one email provider.

## Satellite measurement

Not connected. The page shows the reference's own "isn't available" message and takes manual square footage, labelled "entered by you". No result is ever labelled satellite-verified.

Google options, from Google's published pages read on 2026-12-10 (list prices, USD):

| Service | Price per 1,000 | Free per month |
|---|---|---|
| Solar API, Building Insights | $10.00 | 10,000 |
| Places Autocomplete requests | $2.83 | 10,000 |
| Geocoding | $5.00 | 10,000 |

Building Insights returns roof segment area and pitch. Google's pages give no accuracy percentage and say nothing about moss or number of stories. Washington coverage could not be read from the coverage map, and a location can return "not found". It needs a billing account, a server-side key, and a spot check against JBA's own measurements on known roofs before any figure is trusted.

Storage and email free tiers (Cloudflare, Resend, same date): Workers KV 1,000 writes a day (each photo is a write) with values up to 25 MiB; Resend 100 emails a day, 3,000 a month.

## Test results

- Engine and server: 12 tests pass.
- Headless Chrome against the built page and the real function: 148 checks in 10 scenarios pass (review grid, city search and touch gestures included; roof only, gutter only, guards only, roof + guards, recurring, 3-story, missing satellite, out-of-area address, failed storage, failed network, unavailable date, double submit, back/forward, keyboard).
- Widths 320, 360, 390, 430, 768, 1024, 1440: no horizontal overflow or clipped controls.
- `npm run build` (with `astro check`): 0 errors.
- Not tested: Safari, Firefox, real phones, screen readers.

## Differences from the reference

- Hero photo is a JBA project photo; images are crops from the recording; no gutter before/after slider.
- Reviews: 11 sourced quotes in a grid instead of 50 in scrolling rows. Badges: GAF only.
- City list trimmed to confirmed coverage and reorganised.
- Added: staging banner, demonstration-pricing labels, consent checkbox, quote request for 3-story homes, light/moderate/heavy choice for pitched roofs, extra arrival windows, link to the existing assessment form.
- Wording: "Request this date" instead of "Book for"; "Booking request received" instead of "You're booked in"; no "95% accurate"; no promise to email or text the quote.
- "Program details & cancellation" holds a placeholder; the recording never opens it.

## Limitations before launch

1. No delivery or notification.
2. No crew calendar, so no double-booking protection. Requests are not appointments.
3. Rate limit is per server instance. Needs a Cloudflare rate-limit rule and ideally Turnstile.
4. Duplicate protection is per server instance.
5. City matching is a simple text check; it only flags, never blocks.
6. Consent wording, terms and privacy policy need review before texting anyone.
7. The GAF badge and platform names need to stay current and permitted.

## Client feedback

None yet.

## Launch checklist

- [ ] Pricing approval sheet completed; update `config.ts`, set `approved: true`
- [ ] Every statement and badge confirmed or removed
- [ ] City list reconciled with confirmed coverage
- [ ] Original images supplied
- [ ] Storage bound, notification built and tested to an approved address
- [ ] Rate-limit rule; Turnstile
- [ ] Privacy policy and consent reviewed
- [ ] Decide analytics for `/book/`
- [ ] Decide whether and which CTAs point to `/book/`
- [ ] Safari and real-phone test
- [ ] Remove staging notes

## Staging URL

https://feat-instant-book.jbaroofingwa.pages.dev/book/ (draft PR #37). Checked on 2026-12-10: returns 200 with `noindex`; production `/book/` returns 404; roof-only, guards-only and roof + guards flows pass against the deployed function in test mode.

## Walkthrough for review

1. Pick **Roof cleaning**, then Next.
2. Pick a roof type, drag the before/after picture, set pitch, moss, stories and size.
3. Add gutter guards or skip.
4. Enter made-up contact details.
5. Pick a date, enter an address, request the date. The page confirms the test and says nothing was booked.

Repeat starting from **Gutter cleaning** and **Gutter guards**; choose **3 stories** to see the phone path.
