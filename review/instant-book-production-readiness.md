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

### Launch blockers (in priority order)

1. **Web3Forms delivery verified.** Done only when someone at JBA confirms receipt.
   - The key owner opens the Web3Forms dashboard and confirms the key's destination address, then checks that the staging test (subject starts `[STAGING TEST]`, reference JBA-20261211-TCZ9RE) arrived at JBA's inbox, and its spam folder.
   - Confirm a second JBA person also receives requests, and that the monthly free-plan limit suits expected volume.
   - If it did not arrive, fix the dashboard recipient first. Only then send one more made-up test, with approval.
2. **Pricing approved by Jhony.** `review/instant-book-pricing-approval.md`: every rate marked Reference or Placeholder, bundle and program discounts and terms, minimum charges, the $605-versus-$600 point (2,250 sq ft, flat, moderate moss), blocked dates, arrival windows, 3-story phone rule. Then `approved: true` in `src/lib/booking/config.ts`. Pricing is not to be changed to match the recording.
3. **Statements and figures confirmed or removed.** Program terms (3-year rate lock, 24-hour card charge, cancellation), the warranties, "GAF Master Elite" wording, Google 5.0 / 111 and Thumbtack 4.9 / 465 (re-check on launch day; last checked 2026-12-10), "Licensed" label.
4. **Privacy and consent.** Review the SMS/email consent sentence, the privacy policy and terms against what this form collects and sends to Web3Forms.
5. **Abuse protection.** A Cloudflare rate-limit rule for `/api/book` (account owner; the in-code limit is per server instance only).
6. **Switch-on steps** (after 1 to 5): remove the staging banner and staging notes, take the PR out of draft, merge with explicit approval, verify the Cloudflare deployment and live `/book/`, then decide where appointment buttons point.
7. **Safari and iPhone check** of the booking flow (only Chrome was tested).

### Optional improvements
- Original or approved replacement hero and before/after images (see section 1).
- Paid Web3Forms plan: photo attachments, domain restriction, CAPTCHA, server-side send (closes the "fields pass through the browser" gap).
- Cloudflare Turnstile; analytics decision for `/book/` (none today).
- Confirmation email to the customer; CRM or calendar hookup; crew calendar so slots can be limited.
- Satellite-derived roof-size estimate: connected on staging (free USA Structures building outlines, CC BY 4.0), not yet tested by hand. Jhony says the precision of their prototype is enough for the business; that is their standard, not proof of accuracy.
- Accessibility pass with a screen reader; real-phone testing beyond Safari.
