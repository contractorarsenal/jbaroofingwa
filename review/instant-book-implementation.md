# Instant Book: implementation record

Status: **staging only.** Not merged, not linked from the production site, pricing not approved.
Branch `feat/instant-book`. Route `/book/`. Date: 2026-12-10.

## Reference

The original app link could not be opened (page not found / access denied). The build follows two things supplied by the project owner: a 2 minute 26 second screen recording of the app, and a Markdown export of its text. Neither is committed.

The recording does not show every state. Unseen states follow the text export or the brief, and are listed under "Differences".

## Design requirements met

Black, charcoal, gold and white; bear logo; condensed headlines (Saira Condensed, new dependency) with Inter body text; image service cards with gold selected borders and hover lift; five-segment progress bar; sticky price card on desktop and bottom price bar on mobile; interactive before/after slider; scrolling badge row; review carousel; FAQ accordion; city search.

## Refinement round (2026-12-10)

- **Reviews:** the two edge-to-edge scrolling rows are now a contained panel with the rating cards and a scroll-snap carousel (3 columns × 2 rows desktop, 2 × 2 tablet, 1 card on phones). Edge fades appear only where more cards exist; previous/pause/next buttons; auto-advance every 5 seconds that stops once the visitor touches it, and is off under reduced motion.
- **Spacing:** one spacing scale; a divider above each question; more room between major sections.
- **Touch:** before/after slider ignores vertical swipes; roof size and gutter length have − / + buttons and a stated range with a notice when a typed value is adjusted; selected cards show a check mark; 44px minimum tap targets; hover lift off on touch screens; errors sit under their field and clear on typing; the bottom price bar hides while typing and when the full price card is on screen.
- **Motion:** progress fill, price pulse, add-on reveal, loading spinner; all off or reduced under reduced motion.

Intentional departures from the original, for usability: the carousel and its heading, the check mark, the − / + buttons, the dividers.

### Review substantiation (checked 2026-12-10)

| Claim | Result |
|---|---|
| Thumbtack 4.9, 465 reviews, Licensed | Confirmed on the public Thumbtack page. It also lists Top Pro for 2022–2025 |
| Google 5.0, 111 reviews | **Not confirmed** (automated check blocked). The main site records 101 |
| 576 combined | Depends on the Google figure; the page says so |
| 50 quotes | 11 match Google reviews published on the main site and are labelled "Google review". The other 39 are labelled "Customer review" until their source is confirmed |

### Attribution

Per current policy no floating badge is added. One small footer credit exists, on `/book/` only (`src/pages/book/index.astro`, `.credit`). Left unchanged pending a decision.

## Files

| Path | Purpose |
|---|---|
| `src/pages/book/index.astro` | Page. Standalone: does not use `BaseLayout`, so no analytics or tag scripts load |
| `src/styles/book.css` | Styles, scoped to this page |
| `src/lib/booking/config.ts` | All rates, discounts, limits, dates and windows |
| `src/lib/booking/pricing.ts` | Pricing engine, used by page and server |
| `src/lib/booking/validate.ts` | Shared validation |
| `src/lib/booking/client.ts` | Browser controller |
| `src/lib/booking/areas.ts`, `reviews.json`, `faq.json` | Content from the reference |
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
- Headless Chrome against the built page and the real function: 153 checks in 10 scenarios pass (carousel and touch gestures added; roof only, gutter only, guards only, roof + guards, recurring, 3-story, missing satellite, out-of-area address, failed storage, failed network, unavailable date, double submit, back/forward, keyboard).
- Widths 320, 360, 390, 430, 768, 1024, 1440: no horizontal overflow or clipped controls.
- `npm run build` (with `astro check`): 0 errors.
- Not tested: Safari, Firefox, real phones, screen readers.

## Differences from the reference

- Hero photo is a JBA project photo; the original could not be recovered.
- Images are low-resolution crops from the recording. No gutter before/after slider (images missing).
- Added: staging banner and notes, consent checkbox, "send a quote request" for 3-story homes, light/moderate/heavy choice for pitched roofs, extra arrival windows, footer link to the existing assessment form, footer attribution.
- Changed wording: "Request this date" instead of "Book for"; "Booking request received" instead of "You're booked in"; removed "about 95% accurate"; removed the promise to email and text the quote.
- "Program details & cancellation" holds a placeholder; the recording never opens it.

## Missing assets

Original logo-badge, GAF/Google/Top Pro badges, three service images, three roof images, mesh guard image, gutter before/after, hero photo.

## Limitations before launch

1. No delivery or notification.
2. No crew calendar, so no double-booking protection. Requests are not appointments.
3. Rate limit is per server instance. Needs a Cloudflare rate-limit rule and ideally Turnstile.
4. Duplicate protection is per server instance.
5. City matching is a simple text check; it only flags, never blocks.
6. Consent wording, terms and privacy policy need review before texting anyone.
7. Third-party badges need permission and current proof of status.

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
