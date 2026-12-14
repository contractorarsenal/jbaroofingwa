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

## Server and delivery (Web3Forms, 2026-12-11)

Flow: the page sends the selections to `POST /api/book`. The function checks origin, content type, size, a honeypot, a per-instance rate limit, every choice and field, and the date. It recalculates the price itself and rejects a browser total that disagrees (409). It returns the email fields it built from its own result, with a reference derived from the request's idempotency key (a retry keeps the same number). The browser then posts those fields to Web3Forms and shows success only when Web3Forms answers `success: true`. Any failure shows an error, keeps the form filled, re-enables the button and allows a retry. Nothing is stored or logged.

Why the browser posts to Web3Forms: its docs say server-side use "requires paid plan + server IP whitelisting", and file attachments are a Pro feature. So photo upload was removed from the page; nothing the customer attaches would reach JBA on the free plan. Trade-off: the email fields pass through the browser after the server prepared them, so a determined person could alter them before sending. JBA confirms every request by phone, and the reference lets a request be checked, but this is not tamper-proof. A paid plan with a server-side call would close the gap.

Each email carries: customer name, email, phone, address; services, roof type/size/stories/moss/pitch, program, gutter length and plan, guard material, add-ons; itemized lines, discounts, estimated total; pricing status ("DEMONSTRATION pricing, not approved by JBA" while `approved` is false); preferred date and arrival window; notes; out-of-area flag; reference; "NOT confirmed" request type; staging emails are tagged `[STAGING TEST]` in the subject. `replyto` is the customer's email.

Success wording: "Your booking request has been received. Our team will contact you to confirm availability." The page never says "booked" or "confirmed". 3-story homes send a quote request with no price.

| State | Behaviour |
|---|---|
| Preview host | Works; subject tagged `[STAGING TEST]` |
| Not a preview host while pricing is unapproved | Refused (403) |
| Production build while pricing is unapproved | Page shows "not open yet" and the phone number |

Where the key delivers is set in the Web3Forms dashboard and cannot be read from outside it.

### Controlled delivery test (2026-12-11)

One submission from the staging page with made-up details (name "TEST IGNORE", fictional 555-01xx phone, notes saying to ignore it): roof + aluminum guards, $1,660, reference `JBA-20261211-TCZ9RE`. Web3Forms returned HTTP 200 `success: true` and the page showed the success wording. The email did **not** appear in the Gmail inbox of the account that ran this session, so it went to a different address. **Recipient not verified:** nobody has confirmed it reached JBA. No second test was sent.

## Future CRM and calendar options (not built)

- Web3Forms webhook (Pro) to a CRM or Make/Zapier scenario, to create a lead and task from each request.
- Google Calendar API: create a tentative event per request; a calendar of crew availability would also allow real slot limits and double-booking protection.
- A booking tool (Jobber, Housecall Pro, ServiceTitan) if JBA already uses one: its own request form could replace this page's delivery.
- Resend or similar for a confirmation email to the customer, once JBA approves the wording.
Each needs JBA's decision, an account owner and a privacy review.

## Satellite measurement

`POST /api/measure` looks up the typed street address in USA Structures (FEMA / Oak Ridge National Laboratory, CC BY 4.0): free public service, no key or billing. Only the house number and ZIP or city are sent to it. The page fills roof size from the building outline, adjusted for the selected pitch, and the price updates. Manual entry always overrides.

Limits: the outline is the area seen from above, not a survey of the roof surface. An estimate is made only when exactly one residential building carries that street address; units, several buildings, non-residential buildings, sizes outside 500 to 6,000 sq ft, and service errors fall back to manual entry. Pitch, material and moss are never detected. The service has no uptime guarantee. The rate limit is per server instance only. Real-address accuracy has not been measured.

Google options, from Google's published pages read on 2026-12-10 (list prices, USD):

| Service | Price per 1,000 | Free per month |
|---|---|---|
| Solar API, Building Insights | $10.00 | 10,000 |
| Places Autocomplete requests | $2.83 | 10,000 |
| Geocoding | $5.00 | 10,000 |

Building Insights returns roof segment area and pitch. Google's pages give no accuracy percentage and say nothing about moss or number of stories. Washington coverage could not be read from the coverage map, and a location can return "not found". It needs a billing account, a server-side key, and a spot check against JBA's own measurements on known roofs before any figure is trusted.

Storage and email free tiers (Cloudflare, Resend, same date): Workers KV 1,000 writes a day (each photo is a write) with values up to 25 MiB; Resend 100 emails a day, 3,000 a month.

## Test results

- Engine and server: 13 tests pass (email fields, bundle, stable reference, price mismatch, validation, origin, rate limit).
- Headless Chrome against the built page and the real function, with Web3Forms stubbed inside the page: 148 checks in 10 scenarios pass (after the fidelity pass), including Web3Forms failure, 429 and network failure (error shown, no success, retry keeps the same reference), prepare failure, and double submit (one delivery).
- The same suite against the staging preview passed except for the scenario that makes the most `/api/book` calls, which hit the preview's own 8-requests-per-10-minutes limit from one IP.
- Widths 320, 360, 390, 430, 768, 1024, 1440: no horizontal overflow or clipped controls.
- `npm run build` (with `astro check`): 0 errors.
- Not tested: Safari, Firefox, real phones, screen readers.

## Visual fidelity pass (2026-12-11)

Reference: `Screen Recording 2026-12-11 at 11.58.51 AM.mov` (1716 x 1224, recorded at 1x, so frames give true pixel sizes). Frames were extracted with ffmpeg and measured; the page was captured at the same viewport, states and scroll offsets and compared side by side. Desktop values live in the last block of `src/styles/book.css` (min-width 901 px). Phones keep the earlier adaptation.

Matched to the recording: container 1181 px; form card 665 px and price card 492 px with a 24 px gap and 28 px padding; 40 px section headings; 140 px roof-type images and 1.45 line height on card titles; 12 px gaps on compact cards; 2:1 before/after frame (561 x 280); satellite and moss callouts; control order (steepness, stories, size, moss photos); smaller price-card text and wider star spacing; sticky price card 16 px from the top; hero heading and logo scale; reviews as a wide strip of equal cards with no controls; FAQ as full-width rows; service areas as a panel with the search at the top right, white county headings with a gold rule and pill chips; compact left-aligned footer.

New images cropped from the recording: shingle moss (light, moderate, thick) and tile moss (light, moderate, heavy) photo cards, about 186 px square.

### Remaining differences (cannot be resolved from the sources)
- **Hero background photo**: the reference uses a close shingle-roof photo; the original file is not available and no JBA project photo resembles it. The page keeps a JBA project photo.
- **Before/after images**: the divider only sits at a few positions in the recording, so the full before and after pictures cannot be rebuilt. The older low-resolution crops remain (flat roof 308 x 236 is the weakest) and the flat-roof picture looks more zoomed than the reference.
- **Badge strip**: the reference scrolls Thumbtack Top Pro, 100% satisfaction, Google Guaranteed and GAF badges. Only the GAF badge is shown, because the others are not confirmed for JBA.
- **Reviews**: the reference shows other quotes; only the 11 quotes published on JBA's site are used.
- **Cities**: the reference lists La Conner, Concrete, Lyman, Hamilton and a second Bothell; only confirmed coverage is shown.
- **Price check**: at 2,250 sq ft (flat, moderate moss, 2 stories) the reference shows $605 and this engine gives $600. Ceiling rounding fixes that point but breaks other recorded prices, so rates are untouched. For JBA's pricing sheet.
- **Wording kept truthful**: "about 95% accurate" is not claimed; the price-card line "Demonstration pricing, not yet approved by JBA" is kept; the footer link to the standard form and the Call/Text buttons in the service-area panel were removed to match the reference.
- Page-level scrollbar and the browser frame differ (headless Chrome).

## Differences from the reference

- Hero photo is a JBA project photo; images are crops from the recording; no gutter before/after slider.
- Reviews: 11 sourced quotes in a grid instead of 50 in scrolling rows. Badges: GAF only.
- City list trimmed to confirmed coverage and reorganised.
- Added: staging banner, demonstration-pricing labels, consent checkbox, quote request for 3-story homes, light/moderate/heavy choice for pitched roofs, extra arrival windows, link to the existing assessment form.
- Wording: "Request this date" instead of "Book for"; "Booking request received" instead of "You're booked in"; no "95% accurate"; no promise to email or text the quote.
- "Program details & cancellation" holds a placeholder; the recording never opens it.

## Limitations before launch

1. Delivery recipient unverified (see controlled test). Free plan: no attachments, no server-side call, no domain restriction or CAPTCHA.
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
- [ ] Confirm in the Web3Forms dashboard (key owner) that the key delivers to JBA's address, and that a second JBA person receives it
- [ ] Decide on a paid plan (attachments, server-side send, domain restriction, Turnstile)
- [ ] Rate-limit rule; Turnstile
- [ ] Privacy policy and consent reviewed
- [ ] Decide analytics for `/book/`
- [ ] Decide whether and which CTAs point to `/book/`
- [ ] Safari and real-phone test
- [ ] Remove staging notes

## Staging URL

https://feat-instant-book.jbaroofingwa.pages.dev/book/ (draft PR #37). Checked on 2026-12-10: returns 200 with `noindex`; production `/book/` returns 404; one controlled Web3Forms submission on 2026-12-11 (see above).

## Walkthrough for review

1. Pick **Roof cleaning**, then Next.
2. Pick a roof type, drag the before/after picture, set pitch, moss, stories and size.
3. Add gutter guards or skip.
4. Enter made-up contact details.
5. Pick a date, enter an address, request the date. On staging this really emails a request, so use only made-up details. The page says the request was received and not confirmed.

Repeat starting from **Gutter cleaning** and **Gutter guards**; choose **3 stories** to see the phone path.
