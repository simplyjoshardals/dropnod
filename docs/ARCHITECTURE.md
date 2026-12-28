# ARCHITECTURE.md: DropNod

*Drafted 9 December 2026. Read with REQUIREMENTS.md. The reasons behind each decision are in DECISIONS.md.*

## 1. Overview

**Cloudflare Pages serves the site at `*.pages.dev`; one small private Worker does the back-end work:**

- **Static pages:** a Next.js static export (landing, create, vendor, buyer, rider, privacy).
- **A small API:** Hono routes under `/api/*` in a separate Worker. A one-file Pages Function forwards `/api/*` to it through a service binding, so there is one address and no CORS. Pages cannot run Cron Triggers or rate-limiting bindings, which is why the Worker exists.
- **D1 database:** cards, the opt-in contact list and anonymous daily counts.
- **Cron Trigger:** deletes expired cards.

**Why not server-rendered Next.js?** The free Worker allows 10 ms of CPU per request and a 3 MB compressed bundle. Rendering React on the server risks both. Static files plus a tiny API stays well clear.

```mermaid
flowchart LR
  subgraph Phone["Browser (vendor, buyer, rider)"]
    P[Static Next.js page]
    L[(localStorage: today's vendor cards)]
  end
  subgraph CF["Cloudflare"]
    A[Static assets]
    W[Worker API: Hono]
    D[(D1)]
    C[Cron Trigger]
  end
  A -->|HTML, JS, CSS| P
  P <-->|JSON + token header| W
  P <--> L
  W <--> D
  C -->|purge expired| D
  P -.wa.me link.-> WA[WhatsApp]
  P -.map link.-> M[Google Maps]
```

### Link format

`/c/#<token>`, and likewise `/v/` and `/r/`.

The part after `#` is never sent to the server when the page loads. So tokens stay out of page request logs, link-preview bots see only a generic preview, and one static page serves every card. The page sends the token to the API in a header.

**Token:** `cardId.role.signature`, signed with HMAC-SHA256 using the server secret `TOKEN_SECRET`. The role part is `v`, `c`, or `r` plus the rider version (`r2`), and it is inside the signed text. So the signature is checked first, with no database read, and forged tokens never cost D1 reads. Only then is the card loaded and the rider version compared. Code: `worker/lib/tokens.ts`.

- No tokens are stored, and the vendor page can always rebuild the buyer and rider links.
- Swapping the rider bumps `riderVersion`, which kills the old link, and gives the new rider all five PIN tries. The vendor and customer links are not affected.
- There is no key rotation in v1: if `TOKEN_SECRET` leaks, every link must be reissued. The `v1|` prefix in the signed text leaves room to add one.
- If `TOKEN_SECRET` is missing or shorter than 32 characters the Worker answers 503. It never accepts or signs anything.
- Deleting the card kills all three.

## 2. Key data flows

### A. Vendor creates a card
1. **Browser:** vendor fills the form; the page validates it and generates a request ID.
2. **Server:** Worker rate-limits by IP address (058), validates again with the same Zod schema, and inserts the card and delivery PIN (`INSERT ... ON CONFLICT(request_id) DO NOTHING`). A repeated request ID returns the original card and links, so retries on bad data don't duplicate it, even when two arrive at once. Then it saves the opt-in and the `card_created` count (the other counts are written when a pass is first opened, answered and delivered), and returns the vendor card with three link paths.
3. **Server:** returns the three links.
4. **Browser:** saves the vendor link in `localStorage`; shows "Send to buyer", "Send to rider" and "Save my link".
5. **Third party:** WhatsApp opens with a prefilled message.

### B. Buyer responds
1. **Browser:** opens `/c/#token`, shows a skeleton, calls `GET /api/card`.
2. **Server:** verifies the signature and returns only buyer-visible fields.
3. **Browser:** buyer confirms or asks to reschedule; adds landmark and gate code; may allow one GPS reading.
4. **Server:** validates and checks the card version, then saves.
5. **Browser:** shows "Send Update to Vendor on WhatsApp".

The prefilled message holds only the buyer's name, item and new status. It never contains the vendor link, which the buyer must not have.

### C. Rider delivers
1. **Browser:** opens `/r/#token`; fetches status, address, gate code and pin.
2. **Third party:** taps the map link, which opens Google Maps.
3. **Browser:** buyer gives the 4-digit PIN; rider enters it.
4. **Server:** first spends one of five tries in one atomic update (so parallel guesses cannot exceed five), then compares the PIN, then marks `DELIVERED` in a second update that re-checks the pass is still confirmed.
5. **Browser:** shows success only when the server answers that the pass is delivered. Without a connection, or when the answer is slow or unclear, it says the delivery is **not yet recorded** and the rider presses the same button again (a repeat of the same PIN is safe).

Pages refetch when they regain focus and have a refresh button. No realtime connection or polling.

## 3. Tech decisions

| Choice | Recommendation | Alternatives | Why | Change my mind if |
|---|---|---|---|---|
| Frontend | Next.js App Router, static export, Tailwind | Next.js SSR via vinext or OpenNext; Vite + React | You know it; good for SEO; no render CPU | You need per-card server rendering |
| Hosting | Pages for the site + a private Worker | Workers with static assets (one deploy, `workers.dev` address) | Gives the `pages.dev` address and keeps cron and rate limits | You buy a domain and want one deploy |
| API | Hono | Plain `fetch` handler | Small, typed routing | Routes stay under about 5 and you'd rather skip a dependency |
| Database | D1 | Supabase Postgres | Same platform; no weekly-inactivity pause | You need Postgres features or built-in auth |
| Access control | Signed capability links | Supabase Auth, OTP login | No sign-up, no paid SMS | Paid vendor accounts arrive |
| Validation | Zod, shared by page and API | Hand-written checks | One source of types and rules | Bundle budget is exceeded |
| State | React state; `localStorage` for the vendor list | TanStack Query, Zustand | Very little shared state | Fetching and caching get messy |
| Files | None | R2 | No photos in v1 | Photo proof returns |
| Tests | Vitest for rules and API; one Playwright flow | Manual only | Tokens, PIN and field filtering must be right | n/a |

**Cloudflare's current advice for server-rendered Next.js is vinext**, a newer reimplementation on Vite. A static export avoids depending on it.

## 4. Third-party services and cost

| Service | Free limit | At the limit | Privacy or billing catch |
|---|---|---|---|
| Workers | 100,000 API requests/day, 10 ms CPU | Requests fail | Logs must never include tokens or bodies |
| Static assets | Free and unlimited requests | n/a | None expected |
| D1 | 5M rows read and 100k written/day; 500 MB per database | Queries error until midnight UTC | Time Travel can restore data for 7 days on Free |
| Cron Triggers | 5 per account | Cannot add more | One is enough |
| WhatsApp `wa.me` | No fee | n/a | Message text goes through WhatsApp |
| Google Maps link | No key or fee for a plain link | n/a | Location reaches Google when the rider taps |
| `.xyz` domain (optional) | **Not free** | Lapses if not renewed | Check the renewal price, not only year one |

**The Time Travel catch matters:** a card deleted at 72 hours may still be recoverable from database history for 7 more days. Say so in the privacy notice.

**Verify before building:** these limits and Cloudflare's terms for commercial use. The rate-limiting binding is enforced on this account's free plan (tested on the live site, 25 December 2026, DECISIONS 058).

## 5. Failure modes

| Failure | Handling |
|---|---|
| Slow or dropped network | Keep form input, show retry, make create idempotent |
| API or D1 down or over limit | Clear message with a phone or WhatsApp fallback; never show false success |
| Bad input | Validate on server; field-level errors |
| Two people update at once | Card version number; reject stale writes and reload |
| Expired, deleted or bad link | One "card no longer available" screen |
| GPS denied or inaccurate | Typed landmark is the main field; pin is optional |
| In-app browser (X app) has separate storage and blocks GPS | "Save my link" message after creating a pass; GPS denied message offers "open in your browser" (spike, T0.5) |
| PIN guessing | Lock after 5 wrong attempts |
| Spam card creation | Rate limit; add Turnstile only if abused |
| Cron misses a run | Next run deletes everything overdue; API refuses expired cards anyway |

## 6. Security boundaries

| Action | Vendor | Buyer | Rider |
|---|---|---|---|
| View address, gate code, pin | Yes | Yes | Yes, current rider only |
| View delivery PIN | No (not displayed) | Yes | **Never** |
| Edit window, rider, cancel | Yes | No | No |
| Confirm, request reschedule, add location | No | Yes | No |
| Mark delivered | Without PIN, with reason | No | With PIN |

- **Everything is enforced in the Worker.** Hiding a button is not security.
- **Secrets:** the signing key is a Worker secret, never in the repo or a `NEXT_PUBLIC_` variable.
- **Headers:** `no-referrer`, a strict Content Security Policy, `no-store` on API responses, `noindex` on card pages.
- **No analytics scripts on card pages.**
- **Known limit:** anyone holding a link has that role. A forwarded buyer link exposes the PIN. A vendor can build the buyer link, so the PIN is not proof against the vendor.

## 7. Project structure

```
app/                  # pages: /, /new, /v, /c, /r, /privacy
app/fonts/            # self-hosted font files and licences
components/           # shared UI: Barrier, Button, Field, Notice, PassBlock, ChoiceButtons, Fold, DateField, LinkButton, CopyButton, SharePanel, CodeBlock, CardMessage, CustomerPass, DirectionsBlock, ContactBlock, RiderPass, PinEntry, VendorPass, RiderBlock, AnswerBlock, MoveTimeForm, CloseBlock (with DeleteBlock), Dialog, PassDeleted, RescheduleBlock, WhenPicker, VerdictHeader, StaleBar, ShareButtons, Logbook, Badge, PassPreview, ContactOptOut, GrowthPrompt ( server components import icons from @phosphor-icons/react/dist/ssr, using the Icon-suffixed names)
app/new/              # /new: page.tsx (server) and NewPass.tsx (the form, client)
app/r/                # /r/#: page.tsx (server) and RiderScreen.tsx (client)
app/v/                # /v/#: page.tsx (server) and VendorScreen.tsx (client)
app/sitemap.ts, app/robots.ts  # built into sitemap.xml and robots.txt; a new public page is added to the sitemap list
lib/guides.ts         # the guide pages' addresses and link words
lib/previews.ts       # SITE_URL and what a shared link looks like (fixed words, two pictures)
lib/client/           # growth.ts (counts a tap on the growth prompt), api.ts (fetch with 10s timeout), storage.ts (safe localStorage), draftName.ts (the name tried out on `/`, carried to `/new`), logbook.ts (the saved passes checked with the server, filtered and sorted), useLogbook.ts (loads and re-checks it for the screen), useHash.ts (the part of the address after #), newPass.ts (form checks, request-id rule, failure wording), share.ts (WhatsApp message wording and wa.me links), cardState.ts (link from the address, response to screen state), useCard.ts (loads the card for a link; `replace()` puts a newer card on screen; `refreshed` counts the checks that got an answer, so a screen can drop what was true only until the pass was read again; `authed()` in api.ts sends the token in a header, with an optional JSON body), confirm.ts (the one-tap call and what its answer means for the screen), location.ts (one GPS reading: good, weak or why not), details.ts (saving where the rider should stop, through the confirm endpoint), maps.ts (the rider's map link), deliver.ts (sending the rider's PIN and what each answer means for the screen), vendorAnswer.ts (the vendor's approve, keep-the-old-time and set-another-time calls and what each reply means for the screen), vendorClose.ts (the vendor's cancel, delivered-without-the-PIN and delete calls and what each reply means for the screen)
shared/               # used by page and Worker: schemas.ts (Zod request bodies), phone.ts (normalising, display and as-you-type spacing of Nigerian numbers), status.ts (status rules), windows.ts (window and expiry rules), lagos.ts (Lagos days, clock times and window labels), card.ts (response types)
worker/
  env.d.ts            # types the TOKEN_SECRET secret (not in wrangler.jsonc)
  index.ts            # entry: fetch + scheduled
  wrangler.jsonc      # API Worker: D1, the hourly cron and the three rate limits
  routes/             # one file per role
  routes/cards.ts     # POST /api/cards (no token)
  routes/events.ts    # POST /api/events/growth (no token, no body)
  routes/card.ts      # GET /api/card, POST /api/card/seen, POST /api/card/confirm, POST /api/card/deliver, POST /api/card/reschedule, PUT /api/card/rider, POST /api/card/reschedule/approve, POST /api/card/reschedule/decline, PUT /api/card/window, POST /api/card/cancel, POST /api/card/delivered-no-pin, DELETE /api/card (token routes; more actions join it in later tasks)
  db/cards.ts         # the SQL for cards, leads and counts (createCard, confirmCard, requestReschedule, swapRider, approveReschedule, declineReschedule, changeWindow, cancelCard, markDeliveredNoPin, deleteCard, hasLead)
  db/counts.ts        # daily_counts writes (countStatement, bumpCount: best effort)
  lib/                # tokens, auth (header to card and role), body (read and check a JSON body, 4 KB limit), links, pin, errors, serialize (vendor, customer, rider: each written out field by field), types, rateLimit (the check all limits go through)
  db/                 # queries
functions/api/        # forwards /api/* to the Worker (own tsconfig.json, so editors find the Cloudflare types)
migrations/           # D1 SQL
tests/                # Vitest
docs/                 # these planning documents
public/               # static files and _headers (CSP line filled in at build)
scripts/              # build helpers: icons.mjs writes components/icons/ (only the styles used); flatten-prefetch.mjs fixes file names from a Windows build; csp.mjs hashes inline scripts after next build
wrangler.jsonc        # Pages project and service binding
```

Status rules live in `shared/` as pure functions, so they are easy to test.

### Learning from launch without interviews
Count, by day and with no personal data: cards created, buyer pages opened, buyer responses, deliveries, and growth-prompt clicks. Add a "Tell me what broke" link to your X profile.

## 8. Decisions to postpone

- Vendor accounts, OTP and the paid tier
- Rider book and analytics dashboard
- Offline support and PWA install
- Photo storage, payments, automatic notifications
- Turnstile
- Custom domain, until people find the product useful on `pages.dev`

## 9. Frontend architecture

| Concern | Decision | Why |
|---|---|---|
| Server and client components | Pages and static text are server components rendered at build; card screens and forms are client components | Smallest JavaScript |
| UI state | React state and one `useCard(role)` hook (reads the token from the address, fetches; refetch on focus and actions come with the screens that need them). No global store | Three screens share one shape |
| Data and caching | Typed `fetch` client with a 10s timeout; no cached card data on the device | Private, and never silently stale |
| Forms | Native forms with the shared Zod schemas; `zod/mini`, because the full library did not fit the size budget (059) | No form library needed |
| UI libraries | Phosphor icons only, copied into `components/icons/` (059); native `<dialog>`; own components | Distinct look, small bundle |
| Fonts | `next/font/local` with files in `app/fonts/` | No Google request, and the build works offline |
| Tests | Vitest + Testing Library; one Playwright flow with `@axe-core/playwright` (`e2e/flow.spec.ts`, `yarn e2e`); security cases against a running site (`yarn check:security`) (060) | Free and enough |

Install with Yarn 4 (`nodeLinker: node-modules`). Next.js 16 and Tailwind 4. Static export does not support `cacheComponents` or `partialPrefetching`, so both stay off. Import only the icons used.

**Prefetch file names:** on Windows, Next.js 16 writes a page's prefetch files into folders, while the browser asks for dotted names, so they were 404s on the live site ([vercel/next.js#92339](https://github.com/vercel/next.js/issues/92339)). `yarn build` runs `scripts/flatten-prefetch.mjs` to rename them. Remove it when Next.js fixes the export.

**Weight (059):** first-load JavaScript is budgeted and checked by `yarn size` after `yarn build`. Import rules from `zod/mini` only, icons from `components/icons/` (add one in `scripts/icons.mjs`, then run `node scripts/icons.mjs`), and reach `shared/schemas` from the seller's pass through `lib/client/loadSchemas.ts`. A static import of the schemas there puts the library back in the first load.

**CSP:** a static export contains inline scripts and cannot use per-request nonces. `yarn build` runs `next build` and then `scripts/csp.mjs`, which hashes every inline script in `out/**/*.html` and fills the `Content-Security-Policy` line in `out/_headers`. It is a real header, not a `<meta>` tag, because a meta tag ignores `frame-ancestors`. One policy applies to `/*` (the union of all page hashes), because the 404 page is served on any unknown URL. The policy is `default-src 'none'`, scripts from `'self'` plus hashes only, `connect-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`. `style-src-attr 'unsafe-inline'` is allowed only because the Barrier sets its angle in a style attribute. When a later slice needs a third-party host (map tiles), add it to `buildCsp` in `scripts/csp.mjs`. Other headers (`Referrer-Policy: no-referrer`, `nosniff`, `Permissions-Policy` allowing geolocation, `X-Robots-Tag: noindex` on `/c/*`, `/v/*`, `/r/*`, long cache on `/_next/static/*`) live in `public/_headers`. Pages Functions and the Worker do not get `_headers`; the Worker sets `no-store` itself. If a page change adds a new kind of inline script, the build picks it up automatically; a CSP error in the console after deploy means the build was skipped (use `yarn deploy:site`, not a bare `next build`).

**Browser storage keys (convenience only):** `dropnod:vendor` (business name and number, to prefill) and `dropnod:passes` (up to 50 created passes, newest first, each with its private vendor link). Both are read and written through `lib/client/storage.ts`, which never throws. A saved pass is returned only if every field has the right type and its link is `/v/#…`; deleting a pass removes it from the list (044). The logbook asks the server about each saved pass and removes the ones that are `GONE` (045). `sessionStorage` holds one more, `dropnod:draft-name`: the customer's name tried out on `/`, to prefill `/new`. It is removed when a pass is created, never goes in the address, and `lib/client/draftName.ts` never throws (046). The form uses uncontrolled inputs read with `FormData`, and `useSyncExternalStore` for the saved vendor details and the clock, so the static page hydrates without a mismatch.

**Local development:** apply `output: 'export'` only to production builds. In development, run `yarn dev:api` (port 8787) beside `yarn dev`, which rewrites `/api/*` to it. Before a deploy, check the built site with `yarn preview` while `yarn dev:api` runs. Worker code and `functions/` each have their own `tsconfig.json`, and the Cloudflare types (`PagesFunction`, `Fetcher`) are generated by `yarn typecheck` into `worker/worker-configuration.d.ts`. If your editor shows "Cannot find name 'PagesFunction'", run `yarn typecheck` once and restart the TypeScript server.

The forwarded request keeps the visitor's IP in `cf-connecting-ip` (tested on the live site). Cloudflare's logs replace the value of any header whose name contains "auth" with `REDACTED` ([tail handler docs](https://developers.cloudflare.com/workers/runtime-apis/handlers/tail/), read 28 December 2026), and the Worker never logs headers.

**Looking at every screen locally (development only).**
- `yarn try:status <STATUS>` sets the newest card in your local database to AWAITING_BUYER, CONFIRMED, RESCHEDULE_REQUESTED, DELIVERED or CANCELLED then you reload the page. Switches: `--place` (landmark, gate code, instruction), `--passed` (window in the past, to see "That time has passed"), `--future` (window about a day ahead again), `--note-only` (with RESCHEDULE_REQUESTED: a note and no new time). It sets the fields each status needs together (a delivered card must have a delivery time, for example), and it only touches the local database. `yarn try:card` prints the three links of the card it makes. Remove it when the real buttons exist, if you like.
- `/c/#demo-offline`, `demo-timeout`, `demo-server-down`, `demo-rate-limited`, `demo-unavailable`, `demo-loading` and `demo-slow` show the message and loading screens without breaking anything. They work only under `yarn dev`: the check is on `NODE_ENV`, so the production build contains none of it (checked by searching `out/`).

## 10. Hosting setup and SEO

- **Two deploys, API first:** the Worker (`worker/wrangler.jsonc`: D1, cron, rate limit, `workers_dev: false`), then Pages (root `wrangler.jsonc`: service binding `API`). Deploy Pages with `--branch main`, or a slice branch only makes a preview.
- **Name:** `dropnod.pages.dev` is only yours if the project name is free; claim it in T0.2.
- **Indexed:** `/`, `/new`, guide pages and `/privacy`. **Never indexed:** `/v/`, `/c/`, `/r/`, which `robots.txt` still allows so their `noindex` can be read (DECISIONS 055).
- **Built at export time:** titles, descriptions, canonical URLs, `sitemap.xml`, `robots.txt`, structured data and preview image.
- **Site address:** `SITE_URL` in `lib/previews.ts` is the only place it is written (previews, canonical addresses, sitemap, robots, structured data), so a later domain is a one-line change.
- **Moving later:** redirect `pages.dev` to the new domain with 301s. Expect a temporary search dip, and saved logbooks will not carry over.
