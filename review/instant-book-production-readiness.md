# Instant Book: missing assets and production readiness

Status 2026-12-11. PR #37 stays a draft. Nothing here is live: production `/book/` returns 404 and `/assessment/` is unchanged.

## 1. Missing original images

**What was searched**
- The exported Markdown (`Book Online · JBA (Copy).md`): it names image files only by relative path (`img/…`) and embeds no image data.
- The original Claude artifact (`ec46a5e5-…`): not readable through the artifacts connector ("not found") and its public frame URL returns 403 for the page and for every `img/` path tried. Not worked around.
- JBA's own project and general photos in the repo (`public/images/`), `review/private-originals`, and the Downloads and Desktop folders. They hold roof replacement and repair jobs and one macro moss photo. None is a roof-cleaning, gutter-cleaning or guard-install before/after, and none matches the reference hero. Using replacement before/afters as cleaning results would misstate the work, so none were used.

**Still needed from whoever owns the sample app (file names as in the export)**

| File in export | Used for | What staging has now |
|---|---|---|
| hero background (not named in the export) | hero | JBA project photo (`project-03 … after-shingles.jpg`); not the reference's close shingle photo |
| roof before/after, one pair per type (flat, asphalt, tile; not named in the export) | Roof slider | Low-resolution crops from the first recording (flat 308 x 236, asphalt 452 x 244, tile 460 x 244); captioned "Illustration" |
| `img/gutter-before.jpg`, `img/gutter-after.jpg` | Gutter slider | No slider; one gutter photo |
| `img/svc-roof.jpg`, `svc-gutter.jpg`, `svc-guards.jpg` | Service cards | 350 x 262 crops from a recording |
| `img/roof-flat.jpg`, `roof-asphalt.jpg`, `roof-tile.jpg` | Roof type cards | 186 x 138 crops |
| `img/guards-mesh.jpg` and the aluminum screen picture | Guard step | 558 x 346 and 560 x 350 crops |
| moss photos (flat; shingle; tile) and pitch pictures | Condition cards | About 190 px crops from recordings |
| `img/badge-google.png`, `img/badge-toppro.png` | Badge strip | Not shown: not confirmed for JBA |

Already fine: the bear logo (original 560 x 483 file supplied) and the GAF badge (JBA's own `credentials/gaf-master-elite.webp`, 445 x 445).

Whether the sample images are real JBA jobs, stock or illustrations is unknown. The slider caption says "Illustration" and no image is presented as a JBA customer result.

**Launch rule:** missing originals do not block launch if JBA approves the current images as clearly identified illustrations (or supplies replacements). The sliders must not imply they are JBA customer results.

## 2. Production-readiness checklist

Status 2026-12-14. PR #37 is feature-complete for client review and stays a draft. Nothing is live.

### Done
- **Web3Forms delivery:** confirmed received by Jhony (recorded 2026-12-14 on Jay's confirmation; staging test JBA-20261211-TCZ9RE).
- **Roof-size estimate and aerial photo:** working on staging. Free sources only, no keys or billing: USA Structures building outlines (FEMA / ORNL, CC BY 4.0, credited) and aerial photos from NOAA's 2025 Everett imagery where it covers the house (25 cm per pixel, CC0, credited; read in the browser straight from NOAA's public storage, about 1 to 3 MB per lookup) and USGS NAIP Plus elsewhere (about 1 m per pixel, public domain, credited). Jhony accepts the prototype's precision; that is his standard, not proof of accuracy. Results are labelled estimates and the customer can always change the size.
- **Security check:** no secrets in the build (only the Web3Forms key, public by design); `/api/book` and `/api/measure` refuse production requests until pricing is approved, check origin and content type, cap body size and rate-limit per server instance; the address lookup sends only house number and ZIP or city.
- **Privacy check:** `/book/` loads no analytics and stores nothing in the browser; no personal data in URLs. The privacy policy now describes the roof-size lookup and aerial photo (wording needs JBA approval, below).
- **Mobile check:** booking flow, estimate and photo at 390 px (Chrome only).

### Launch blockers
1. **Pricing and maintenance plans approved by Jhony in writing.** Every value in `review/instant-book-pricing-approval.md`: rates, minimums, bundle and program discounts, program terms (3-year rate lock, 24-hour card charge, cancellation), warranties, the $605 vs $600 point, blocked dates and arrival windows. Then set `approved: true` in `src/lib/booking/config.ts`. Until then production shows "not open yet" by design.
2. **Statements confirmed or removed:** "GAF Master Elite" wording, "Licensed" label, Google 5.0 / 111 and Thumbtack 4.9 / 465 (re-check on launch day).
3. **Privacy wording approved by JBA:** the consent sentence on the contact step and the new privacy-policy section on the roof-size lookup.
4. **Rate-limit rule in Cloudflare** for `/api/book` and `/api/measure` (account owner; the in-code limit is per instance only). Needs owner approval of the dashboard change.
5. **Safari on a real iPhone:** one pass through the booking flow, including the estimate.

### Production deployment steps (only with Jay's authorization)
1. Confirm blockers 1 to 5 are closed and recorded in this file.
2. On `feat/instant-book`: set `approved: true` and the approved pricing `version`; remove the staging banner and staging-only notes; `npm run build` passes.
3. Review `git status` and `git diff origin/main...feat/instant-book`; confirm only Instant Book files and the privacy-policy section change.
4. Take PR #37 out of draft; merge only with explicit approval.
5. After merge: confirm Cloudflare's check run succeeded; load `https://jbaroofpro.com/book/` and run one estimate lookup; send one clearly marked test booking only if JBA agrees; confirm `/assessment/` and other pages are unchanged.
6. Decide separately (with approval) whether any site buttons should point to `/book/`.
7. Rollback: revert the merge commit on `main` (no force-push).

### Future improvements (not required for launch)
- **Wider NOAA coverage:** the NOAA 2025 Everett set covers roughly Mukilteo to south Marysville. Its Puget Sound set lies west of JBA's area. Other NOAA flights could be added the same way if they cover JBA cities.
- **Sharper aerial photos in King County:** King County 2025 imagery (3 in per pixel) is far clearer, but it is EagleView imagery under a non-public license. Needs written permission from King County GIS (and EagleView) for commercial web display. Covers King and southwest Snohomish only.
- Original or approved replacement before/after images (section 1).
- Paid Web3Forms features (attachments, CAPTCHA, server-side send), Cloudflare Turnstile, customer confirmation email, calendar or CRM hookup, screen-reader pass.
