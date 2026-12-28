# BUILD_PLAN.md: DropNod

*Assumes about 30 focused hours a week, and that Workers and D1 are new to you. One branch per slice, built with Prompt 6.*

## Order and risk

| Slice | Hours |
|---|---|
| 0. The gate stands | 8 |
| 1. Create a pass | 11 |
| 2. Customer confirms | 10 |
| 3. Rider delivers | 7 |
| 4. Vendor controls | 14 |
| 5. Gate logbook | 3 |
| 6. Front gate | 12 |
| 7. Night shift | 12 |
| **Total** | **77** (about 2½ weeks) |

**Why these are risky**

- **T0.2, T0.4:** Cloudflare setup and CSP on a static export may be unfamiliar.
- **T0.5, T2.4:** WhatsApp's browser may block GPS or lose storage.
- **T1.2, T2.1, T3.2, T4.2:** a mistake exposes another person's data or fakes a delivery.
- **T7.2:** free-tier behaviour of the rate-limit binding was unconfirmed; it works (DECISIONS 058).

## Definition of done (every slice)

A list to repeat for each new slice, so its boxes stay empty.

- [ ] Works on the deployed site on a real phone, opened from WhatsApp
- [ ] `yarn test`, `yarn typecheck` and `yarn lint` pass
- [ ] Loading, empty, error and success states handled
- [ ] No console errors; works at 360px
- [ ] No secrets in the repo or client bundle
- [ ] Easy for anyone (below)
- [ ] Committed and merged

### Easy for anyone

- [ ] One main action per screen, with an icon and plain words
- [ ] No instructions needed to know what to tap
- [ ] Only necessary fields visible; sensible choices preselected
- [ ] Phone numbers accepted however people type them
- [ ] Mistakes can be fixed, and errors say how
- [ ] Usable with one thumb, large phone text size and bright light

## Slice 0. The gate stands (8h)

The riskiest unknowns, tried while changing course is cheap.

- [x] **T0.1 Scaffold the project** (1h)
  - Build: `yarn create next-app dropnod` (TypeScript, Tailwind, App Router, no `src/`), static export for builds, `cacheComponents` and `partialPrefetching` removed, Yarn `node-modules` linker, Vitest, folders from ARCHITECTURE.md, Git, `.dev.vars` ignored
  - Done when: `yarn build` writes `out/`; `yarn typecheck`, `yarn lint` and `yarn test` pass
  - Depends on: none
- [x] **T0.2 Worker and D1** (2h) · RISKY
  - Build: Pages project and private Worker with a service binding, `yarn add hono`, `yarn add -D wrangler`, `wrangler.jsonc` and `worker/wrangler.jsonc`, D1, both migrations, `/api/health`, dev-only `/api` rewrite
  - Done when: Health route reads D1 locally and on `pages.dev`
  - Depends on: T0.1
- [x] **T0.3 Tokens, fonts and Barrier** (2h)
  - Build: DESIGN.md tokens, two self-hosted fonts, Phosphor, `Barrier` in its three states, 404 "Wrong gate"
  - Done when: 404 matches the mockup at 360px in light and dark
  - Depends on: T0.1
- [x] **T0.4 Security headers** (2h) · RISKY
  - Build: Post-build CSP hash script (`scripts/csp.mjs`) that fills the CSP header in `public/_headers`
  - Done when: Deployed page shows no CSP errors in the console
  - Depends on: T0.2, T0.3
- [x] **T0.5 WhatsApp spike** (1h) · RISKY
  - Build: Throwaway page `/spike/`: fragment, `localStorage`, GPS and link-out tests; send yourself the link (see `docs/SPIKE_WHATSAPP.md`).  The page is deleted after the results are written down
  - Done when: Result written down for WhatsApp's browser on your phone
  - Depends on: T0.2

**Demo to record:** A live 404 page with the barrier.

## Slice 1. Create a pass (11h)

Signed links are what everything else trusts.

- [x] **T1.1 Shared schemas and phone numbers** (2h)
  - Build: Zod schemas, status rules, window and expiry rules, convert `0803...`, `+234...` and spaced numbers to `234...` (Nigerian mobiles only)
  - Done when: Tests cover each format and bad input
  - Depends on: T0.1
- [x] **T1.2 Sign and check tokens** (2h) · RISKY
  - Build: `worker/lib/tokens.ts` (sign, verify, `authorize`; rider version inside the token), `yarn seed:links`, tests against a real SQLite copy of the schema. Needs `TOKEN_SECRET` in `worker/.dev.vars`
  - Done when: Tests reject a changed id, role, signature and rider version
  - Depends on: T0.2
- [x] **T1.3 Create endpoint** (2h)
  - Build: `POST /api/cards` (`worker/routes/cards.ts`) with idempotency, PIN, expiry, vendor serializer and link paths; `yarn try:create` to see it work
  - Done when: Same `requestId` twice makes one row
  - Depends on: T1.1, T1.2
- [x] **T1.4 Create form** (3h)
  - Build: `/new` with Today preselected, windows as large buttons, vendor details remembered, optional fields folded away. Ends in the share panel (T1.5)
  - Done when: Errors show under fields; a failed send keeps everything
  - Depends on: T0.3, T1.1
- [x] **T1.5 Share panel** (2h)
  - Build: `lib/client/share.ts` (greeting by Lagos time, customer, rider and note-to-self messages, `wa.me` links) and `SharePanel` replacing the plain "Pass created" screen: Send to customer, Send to rider, Save my link (to the vendor's own WhatsApp), and a folded "Show or copy the links" box with Copy buttons
  - Done when: Each button opens the right WhatsApp message
  - Depends on: T1.3, T1.4

**Demo to record:** Fill the form, get a WhatsApp message with a working link.

## Slice 2. Customer confirms (10h)

This decides whether the product works at all.

- [x] **T2.1 Read and mark seen** (2h) · RISKY
  - Build: `GET /api/card` with one serializer per role (`worker/lib/serialize.ts`), `POST /api/card/seen` (customer only, first time only, no `version` change), and `worker/lib/auth.ts` (`Authorization: Pass <token>`, all bad tokens give the same `GONE`); `yarn try:card` shows which fields each role receives
  - Done when: Tests show the exact fields each role gets
  - Depends on: T1.2
- [x] **T2.2 Customer pass and states** (3h)
  - Build: `lib/client/useCard.ts` (reads the link after `#`, sends it as `Authorization: Pass`, returns loading / slow / unavailable / offline / timeout / server-down / rate-limited / ready; tells the Worker `seen` once, only while the page is visible) and `/c/`: loading skeleton, unavailable, question with day and time, vendor and rider contacts with Call buttons, PIN with "give this only when you receive your parcel". The Yes button arrives in T2.3 and the new-time button in T4.3. For looking at every screen locally: `yarn try:status` and `/c/#demo-…` (see ARCHITECTURE §9)
  - Done when: Loads without layout jumps; a bad link shows the unavailable screen
  - Depends on: T2.1, T0.3
- [x] **T2.3 One-tap confirm** (2h)
  - Build: `POST /api/card/confirm` (customer link only; `version` guard; `COALESCE` so saved details are never wiped; refused when cancelled, delivered, waiting on a new time or the window has ended; a repeat yes is not an error), the "Yes" button, the barrier lift (it animates by itself; reduced motion shows the final state), plain notices for offline, slow, too many tries, server problems and "This pass changed", and an optional "WhatsApp" button with Call in the vendor's contact. The "new time" button waits for T4.3
  - Done when: Survives reload; a stale version gets a conflict notice
  - Depends on: T2.2
- [x] **T2.4 Where should the rider stop?** (3h) · RISKY
  - Build: Landmark first, gate code behind "Is there a gate or security?", instruction, optional GPS with denied and weak states
  - Done when: Saves with GPS denied; a second confirm wipes nothing
  - Depends on: T2.3

**Demo to record:** A customer taps once and the barrier lifts.

## Slice 3. Rider delivers (7h)

Mistakes here leak data or fake a delivery.

- [x] **T3.1 Rider pass** (3h)
  - Build: `/r/#` verdicts, gate code or "Where to stop" box for open streets, landmark, map link, call button that also shows the number as text (`tel:` fails in the iPhone X browser)
  - Done when: Hidden blocks for missing data; readable outdoors on your phone
  - Depends on: T2.1, T2.2
- [x] **T3.2 Deliver endpoint** (2h) · RISKY
  - Build: `deliver` with the two atomic updates
  - Done when: Wrong sixth try is locked; 20 parallel guesses check at most 5
  - Depends on: T2.1
- [x] **T3.3 PIN entry** (2h)
  - Build: Number keypad, tries left, locked, "not yet recorded"
  - Done when: Offline never shows success
  - Depends on: T3.1, T3.2

**Demo to record:** The full loop: create, confirm, GO, PIN, DELIVERED.

## Slice 4. Vendor controls (14h)

Many actions, familiar work.

- [x] **T4.1 Vendor pass** (2h)
  - Build: `/v/#` status, opened or not, details, share again
  - Done when: All five statuses render from seed data
  - Depends on: T2.1
- [x] **T4.2 Rider add and swap** (2h) · RISKY
  - Build: Endpoint and form
  - Done when: Old rider link stops working
  - Depends on: T4.1
- [x] **T4.3 Customer asks for a new time** (2h)
  - Build: Endpoint and form, and the "I need a new time" button on `/c/` beside Yes
  - Done when: Rider sees DO NOT GO
  - Depends on: T2.3
- [x] **T4.4 Approve, decline, change window** (6h)
  - Build: Three endpoints, expiry recomputed, reschedule fields cleared; and on `/v/#` the vendor's buttons for them: under "Time they asked for", Approve, "Set another time" (day and window picker) and "Keep the old time"; "Change time" on a pass with no request; notices for conflict, not allowed, a time that has passed, a pass too old for the time, offline and slow; after any answer, a block that says what holds now and sends the customer the news
  - Done when: Statuses follow the table in DATA_MODEL.md; a reschedule stops the rider, the vendor approves it, and the rider can deliver; a stale screen gets the conflict notice
  - Depends on: T4.1, T4.3
- [x] **T4.5 Cancel, delete, no-PIN delivery** (2h)
  - Build: Endpoints and confirm dialogs
  - Done when: Delivery without PIN needs a reason and is labelled
  - Depends on: T4.1

**Demo to record:** A reschedule stops the rider, and the vendor approves it.

## Slice 5. Gate logbook (3h)

Low risk.

- [x] **T5.1 Saved passes** (1h)
  - Build: Safe `localStorage` wrapper for vendor links: saved entries checked on read, one pass can be removed, and deleting a pass removes it from the device
  - Done when: Blocked storage does not break the app
  - Depends on: T1.5
- [x] **T5.2 Logbook screen** (2h)
  - Build: `/v/` rows with badges, empty state, remove unavailable
  - Done when: Ten passes load, reschedules first
  - Depends on: T5.1, T4.1

**Demo to record:** A day's deliveries on one screen.

## Slice 6. Front gate (12h)

What strangers see.

- [x] **T6.1 Landing page** (3h)
  - Build: Working pass that prints a typed name, one button, three short plain lines
  - Done when: Makes sense without JavaScript
  - Depends on: T0.3
- [x] **T6.2 Privacy and opt-in** (2h)
  - Build: `/privacy` (include the 7-day database history), unticked box, withdraw endpoint and button, hourly cleanup of expired cards (moved from T7.2)
  - Done when: Opt-in row survives card deletion; withdrawal removes it
  - Depends on: T1.4
- [x] **T6.3 Previews and growth prompt** (2h)
  - Build: Favicon, preview image, metadata, prompt and `growth` event
  - Done when: WhatsApp preview shows no personal details
  - Depends on: T2.2
- [x] **T6.4 SEO basics** (2h)
  - Build: `SITE_URL` (exists since T6.3, in `lib/previews.ts`), titles, descriptions, canonical URLs, `sitemap.ts`, `robots.ts`, structured data, `noindex` on card pages
  - Done when: Sitemap lists only public pages; card pages are `noindex`
  - Depends on: T6.1, T6.2
- [x] **T6.5 Two guide pages** (3h)
  - Build: Plain guides, such as what to send your dispatch rider, and how to cut failed deliveries in Lagos, each linking to `/new`
  - Done when: Each answers one real question in your own words
  - Depends on: T6.4

**Demo to record:** The landing pass printing a name.

## Slice 7. Night shift (12h)

Required before you publish.

- [x] **T7.1 Network states** (3h)
  - Build: Offline, slow, rate limited, server down, window passed
  - Done when: Each can be triggered and looks designed
  - Depends on: T4.5
- [x] **T7.2 Limits and counts** (3h) · RISKY
  - Build: Rate-limit binding, check the daily counts (the hourly cleanup was built in T6.2)
  - Done when: Repeated calls are limited; counts hold no personal data
  - Depends on: T3.2
- [x] **T7.3 Accessibility and weight** (2h)
  - Build: Axe checks, keyboard, screen reader pass, bundle size
  - Done when: No serious axe errors; first-load JavaScript within budget (`yarn size`, DECISIONS 059)
  - Depends on: T6.1
- [x] **T7.4 End-to-end and release** (3h)
  - Build: One Playwright flow, DATA_MODEL security list, production secret, remote migrations
  - Done when: Every security case passes on the deployed site
  - Depends on: T7.1, T7.2, T7.3
- [x] **T7.5 Tell search engines** (1h)
  - Build: Verify the site in Google Search Console and Bing Webmaster Tools, submit the sitemap
  - Done when: Sitemap accepted and the home page requested for indexing
  - Depends on: T7.4

**Demo to record:** Offline and error screens, then the public launch.

## If you run short of time

Cut in this order: printing animation (T6.1), weak-GPS message (T2.4), dark mode, preview image (T6.3), logbook badges (T5.2). **Never cut** T1.2, T2.1, T3.2, T7.2 or the privacy page.
