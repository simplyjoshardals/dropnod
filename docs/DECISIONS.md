# DECISIONS.md: DropNod

*Architecture decision records for everything built from T0.1 to T4.4 (December 2026). Each record says what was decided, why, what it costs, and when to reconsider. The other docs say what the system is. This one says why it is that way.*

**How to read a record.** *Status* is **Accepted** (built and in use), **Planned** (decided, not built yet) or **Open** (not decided). *Where* points to the code or doc that carries the decision. When a decision changes, add a new record that supersedes the old one and say so in "Changes of mind" at the end. Do not rewrite history.

**Index**

| # | Decision | Status |
|---|---|---|
| **Product** | | |
| 001 | A zero-login coordination card, not a delivery platform | Accepted |
| 002 | Validate by shipping, not by interviews | Accepted |
| 003 | Name DropNod, launch on `dropnod.pages.dev` | Accepted |
| 004 | Everything runs on free tiers | Accepted |
| **Platform** | | |
| 005 | Static Next.js site on Pages, private Hono Worker behind it | Accepted |
| 006 | Cloudflare D1 for data | Accepted |
| 007 | One Zod schema set shared by the forms and the API | Accepted |
| 008 | Local development and deploy workflow | Accepted |
| 009 | Yarn 4 and the tooling versions | Accepted |
| **Security** | | |
| 010 | Capability links instead of accounts | Accepted |
| 011 | The token lives after `#` and travels in a header | Accepted |
| 012 | Verify the signature first, and every bad link looks the same | Accepted |
| 013 | One hand-written response shape per role | Accepted |
| 014 | The delivery PIN | Accepted (read side); Planned (deliver) |
| 015 | A strict Content Security Policy from a static export | Accepted |
| 016 | Secrets handling | Accepted |
| **Data** | | |
| 017 | Three tables, with rules enforced by the database | Accepted |
| 018 | Creating a pass is safe to repeat | Accepted |
| 019 | `version` for edits, and `seen` never changes it | Accepted |
| 020 | Retention: windows, expiry and cleanup | Accepted |
| 021 | Vendor opt-in and anonymous counts | Accepted |
| 022 | Phone numbers: Nigerian mobiles, stored one way | Accepted |
| 023 | Time is Lagos time, by arithmetic | Accepted |
| **WhatsApp and the browser** | | |
| 024 | WhatsApp is the delivery channel, and its browsers were tested | Accepted |
| 025 | The share panel and the message wording | Accepted |
| **Interface** | | |
| 026 | The "Gate Pass" design direction | Accepted |
| 027 | Easy for anyone: sizes, text scaling, themes | Accepted |
| 028 | Form behaviour: live checks, our own tick and date box | Accepted |
| 029 | The customer pass screen | Accepted |
| **Process** | | |
| 030 | How the work is done: one task, one patch, tests that can fail | Accepted |
| 031 | Development-only tools never reach production | Accepted |
| **Added later** | | |
| 032 | One-tap confirm | Accepted |
| 033 | One fact, once: the decluttered customer pass | Accepted |
| 034 | Where the rider stops: replace only, weak GPS | Accepted |
| 035 | The rider pass: verdict first, check again on return | Accepted |
| 036 | Delivering with the PIN: spend the try first | Accepted |
| 037 | The rider PIN entry: never show success on a guess | Accepted |
| 038 | The vendor's pass: read first, one verdict, share again | Accepted |
| 039 | Adding and swapping the rider: replace only, a new link, fresh PIN tries | Accepted |
| 040 | Asking for a new time: a request and not a change, and a repeat is not an error | Accepted |
| 041 | The vendor's three answers: stale screens first, a window the pass can live to see | Accepted |
| 042 | The vendor's answer screen: plain words, no dialog, the customer told next, one form | Accepted |
| 043 | Closing a pass: cancel, delivered without the PIN, delete | Accepted |
| 044 | Saved passes: check on read, forget on delete | Accepted |
| 045 | The logbook: what it shows, its order, and when a saved pass is removed | Accepted |
| 046 | The landing page: readable with no context, an example pass, the typed name carried over | Accepted |
| 047 | Leaving the opt-in list: withdraw only, by the vendor link | Accepted |
| 048 | The privacy notice, where it is linked, and the cleanup job | Accepted |
| 049 | Settled wording, and one fact once on every screen | Accepted |
| 050 | Large text, the landing headline, and a form that is sending | Accepted |
| 051 | The rider can call the seller, and the pass number is letters and digits | Accepted |
| 052 | Say what happens next, and never leave someone with nowhere to go | Accepted |
| 053 | The growth prompt: when it shows, where it goes, what is counted | Accepted |
| 054 | Link previews: fixed words, written for whoever receives them | Accepted |
| 055 | What search engines are told | Accepted |
| 056 | The guides: very plain words, nothing invented | Accepted |
| 057 | Network states on an open pass | Accepted |
| 058 | Rate limits: what is limited, by what, and what happens when the limiter fails | Accepted |
| 059 | Keeping first-load JavaScript small | Accepted |

---

## Product

### 001. A zero-login coordination card, not a delivery platform
**Status:** Accepted. **Where:** REQUIREMENTS.md, ARCHITECTURE.md §1.

**Context.** Vendors who sell on WhatsApp and X lose deliveries to a short list of repeating problems: the customer is not there, the rider cannot find the gate, the parcel is handed over without proof. A full delivery platform is large, needs accounts and money, and competes with companies that have funding.

**Decision.** Build one small thing: a "pass" per delivery. The vendor creates it in under 15 seconds. The customer gets a link (confirm, say where to stop, ask for a new time, see a 4-digit PIN). The rider gets a link (go or do not leave, the gate code or where to stop, a call button, enter the PIN to mark it delivered). The vendor gets a link (controls and a logbook). There are no accounts, no passwords and no app to install. Everything travels as WhatsApp links.

**Why.** It matches how the vendors already work, it needs nothing from the customer or rider except tapping a link, and it is small enough to build and run alone. It also puts the product name in front of customers and riders (visibility on X and BiP) and builds a list of vendors who asked to be contacted (see 021).

**Consequences.** Anyone holding a link has the access that link grants, so the security model has to be built on links (010 to 014). There is no recovery by "forgot password": the private vendor link is the way back.

**Reconsider if** vendors ask for accounts, multiple staff, or payments.

### 002. Validate by shipping, not by interviews
**Status:** Accepted. **Where:** REQUIREMENTS.md §8.

**Context.** Joshua is an introvert and will not run user interviews.

**Decision.** Replace interviews with a small thing that can be shipped quickly and measured: the card itself carries the sign-up path (the opt-in), and anonymous daily counts show whether it is used (021). Work proceeds slice by slice so each slice is usable end to end.

**Consequences.** Real feedback arrives only after something is public, so the first slices are built for usefulness and clarity rather than for breadth.

**Reconsider if** usage stalls with no explanation in the counts.

### 003. Name DropNod, launch on `dropnod.pages.dev`
**Status:** Accepted, with checks open. **Where:** all docs, `app/layout.tsx`.

**Decision.** The product is called DropNod. It launches on the free `pages.dev` address. A custom domain waits until people find the product useful (ARCHITECTURE.md §8).

**Open.** `dropnod.pages.dev` is live (confirmed 2026-12-24). A domain and an X handle were never confirmed.

### 004. Everything runs on free tiers
**Status:** Accepted. **Where:** ARCHITECTURE.md §4.

**Decision.** Use only free plans: Pages, Workers, D1 and a Cron Trigger. WhatsApp `wa.me` links and a plain map link need no key or fee. No paid SMS, no paid map tiles.

**Consequences.** Free limits are real (100,000 Worker requests a day, D1 daily row limits). Daily counts make it visible when a limit is near. The rate-limiting binding was confirmed to work on the free plan in T7.2 (058).

**Reconsider if** a limit is hit in real use, or vendor accounts and paid messaging arrive.

---

## Platform

### 005. Static Next.js site on Pages, private Hono Worker behind it
**Status:** Accepted. **Where:** `next.config`, `functions/api/[[path]].ts`, `worker/index.ts`, `worker/wrangler.jsonc`, ARCHITECTURE.md §2, §3, §10.

**Context.** The site is mostly static pages that read a token in the browser. A server-rendered Next.js setup on Cloudflare needs extra tooling and render CPU.

**Decision.** Build Next.js (App Router) as a **static export** and serve it from Cloudflare Pages. The API is a separate Hono **Worker** (`dropnod-api`) that has no public address (`workers_dev` off, preview URLs off). A small Pages Function (`functions/api/[[path]].ts`) forwards every `/api/*` request to the Worker through a **service binding**. The page and the API therefore share one address, with no cross-origin setup.

**Alternatives considered.** Server-rendered Next.js (more tooling, CPU cost); Workers with static assets in one deploy (no `pages.dev` address, though simpler); Vite and React.

**Consequences.** Pages cannot choose headers per request, so the CSP is built at build time (015). Card pages cannot render per card on the server, so they read the token in the browser (011). The Worker can only be reached through the site, which keeps the cron and rate limit in one place.

**Reconsider if** per-card server rendering is needed, or a custom domain makes one deploy simpler.

### 006. Cloudflare D1 for data
**Status:** Accepted. **Where:** `migrations/`, ARCHITECTURE.md §3, DATA_MODEL.md.

**Decision.** Use D1 (SQLite) rather than Supabase Postgres.

**Why.** Same platform as the Worker, no weekly pause for inactivity, and the data is small and relational.

**Consequences.** SQLite rules (`CHECK` constraints, `unixepoch()`) are used as a safety net (017). Tests run the real migrations on a real SQLite file through a small stand-in for D1 (`tests/worker/d1.ts`), so the real SQL is exercised. D1 Time Travel can restore data for 7 days, which matters for privacy (020).

**Reconsider if** Postgres features or built-in auth are needed.

### 007. One Zod schema set shared by the forms and the API
**Status:** Accepted. **Where:** `shared/schemas.ts`, `shared/phone.ts`, `shared/windows.ts`, `shared/status.ts`.

**Decision.** The rules for every body (names, phones, windows, PIN) are written once in `shared/` and imported by both the Worker and the pages. Messages for missing fields are plain words ("Enter the customer's name."), not library defaults.

**Why.** One source of rules and types, so the form and the server cannot disagree.

**Consequences.** The browser check exists only to give instant errors. **The server always checks again**, because anyone can call the API without the form. Anything in `shared/` must work in both a browser and a Worker.

### 008. Local development and deploy workflow
**Status:** Accepted. **Where:** `package.json`, ARCHITECTURE.md §10.

**Decision.**
- `yarn dev` runs Next with a rewrite of `/api` to the local Worker (`yarn dev:api` on port 8787). The rewrite exists **only in development**, because a static export cannot hold rewrites.
- Deploys are manual: `yarn deploy:api` (the Worker), then `yarn deploy:site` (build, then Pages). GitHub is **not** linked to Cloudflare Pages.
- Migrations: `yarn db:migrate:local` and `yarn db:migrate:remote`. The D1 `database_id` is in the repo and is not a secret.
- `yarn typecheck` runs four TypeScript projects (page, `worker/`, `functions/`, `tests/worker/`) because each runs in a different environment.

**Why.** Manual deploys keep Joshua in control and avoid a build service. Separate type projects make editors and CI see the right Cloudflare types.

**Reconsider if** more than one person deploys.

### 009. Yarn 4 and the tooling versions
**Status:** Accepted. **Where:** `package.json`, `.yarnrc.yml`.

**Decision.** Yarn 4.12.0 with `nodeLinker: node-modules`. Next.js 16.5.1, React 19.3.1, Tailwind 4.3.3, TypeScript, Vitest 5, Hono 5, Zod 4, Wrangler 4. Instructions always use `yarn`, never `npm` or `npx`. Joshua's machine is Windows with PowerShell and Node 26.

**Open.** Node 26 compatibility was never verified in the sandbox (it ran Node 22). ESLint 10 produces a peer-version warning with one plugin; lint passes.

---

## Security

### 010. Capability links instead of accounts
**Status:** Accepted. **Where:** `worker/lib/tokens.ts`, `worker/lib/links.ts`, DATA_MODEL.md §3.

**Context.** The people involved (a customer, a rider) will not create accounts, and paid SMS login is not an option.

**Decision.** Access is a **signed link**. A token is `cardId.role.signature`, where role is `v` (vendor), `c` (customer) or `r<N>` (rider, with version N). The signature is `HMAC-SHA256(TOKEN_SECRET, "v1|cardId|role")`, base64url. The card id is 22 characters (128 random bits). The rider's version is inside the signed text, so swapping the rider (raising `rider_version`) kills the old rider link at once.

**Consequences.** Whoever holds a link has that role's access, so links must not leak (011) and the responses must be filtered by role (013). Because the vendor's private link is the only way back to a pass, the app saves it on the device and offers "Save my link" (025).

**Not done.** There is no key rotation in v1. Changing `TOKEN_SECRET` would invalidate every link.

**Reconsider if** paid vendor accounts arrive.

### 011. The token lives after `#` and travels in a header
**Status:** Accepted. **Where:** `lib/client/cardState.ts` (`tokenFromHash`), `lib/client/api.ts` (`authed`), `public/_headers`.

**Decision.** Links look like `/c/#token`. The part after `#` is never sent to any server or written into server logs. The page reads it in the browser and sends it as `Authorization: Pass <token>`. The page sets `Referrer-Policy: no-referrer`, marks card pages `noindex, nofollow`, and the API answers with `Cache-Control: no-store`.

**Consequences.** A token is never in a request address (checked in the browser tests). A bad or empty fragment is handled by the page itself, since a static site has no server to return a 404 for it.

### 012. Verify the signature first, and every bad link looks the same
**Status:** Accepted. **Where:** `worker/lib/tokens.ts` (`verifyToken`, `authorize`), `worker/lib/auth.ts`.

**Decision.**
1. The signature is checked with `crypto.subtle.verify` (constant time) **before** any database read.
2. Then the card is loaded (`expires_at > unixepoch()`), and for riders the version is compared with `rider_version`.
3. Every failure (no header, wrong shape or scheme, forged, role changed, another card's signature, expired or deleted card, replaced rider link) returns the same `GONE` (404). A genuine token used for something its role may not do returns `FORBIDDEN` (403).
4. A missing or short (under 32 characters) `TOKEN_SECRET` throws, and the Worker answers 503. It **fails closed**: it never weakens the links.

**Why.** Different answers would tell an attacker which part of a guess was right.

### 013. One hand-written response shape per role
**Status:** Accepted. **Where:** `worker/lib/serialize.ts`, `shared/card.ts`, BACKEND_CONTRACT.md §2, §3.

**Decision.** `toVendorCard`, `toCustomerCard` and `toRiderCard` each name every field they return. A database row is never sent as it is, and no helper is shared between them.

| | Customer | Rider | Vendor |
|---|---|---|---|
| `deliveryPin` | yes | never | never |
| `vendorPhone` | yes | never | yes |
| `buyerPhone` | never | yes (if given) | yes |
| `pinTriesLeft` | never | yes | never |
| links | never | never | own links |

**Why.** The safe default is that nothing is sent unless it was chosen. A new column stays hidden from every role until someone adds it to a list on purpose. The customer needs the PIN to read it to the rider. The rider must never have it, or could "deliver" without the parcel arriving. The vendor never has it either, so a vendor cannot fake a delivery.

**How it is checked.** Tests compare each role's response keys to an exact list and scan the whole response text for things that must never appear (the quoted PIN, other roles' phones, tokens, column names). Six deliberate breakages (a leaking serializer, a wrong role allowed, `GET` writing, and so on) each made tests fail.

### 014. The delivery PIN
**Status:** Accepted (generation, reading and delivering, T3.2; see 036). **Where:** `worker/lib/pin.ts`, `shared/status.ts` (`MAX_PIN_TRIES`), migrations.

**Decision.** The PIN is 4 digits, made unbiased (values from 2^32 above the largest multiple of 10,000 are thrown away, not reduced with `%`). The customer sees it. The rider enters it. Five wrong tries lock the card (a database `CHECK` caps `pin_attempts` at 5). Delivering uses two atomic updates so that 20 parallel guesses check at most 5 (036). The vendor can mark "delivered without PIN" with a reason (T4.x).

**Consequences.** A locked card needs the vendor to confirm delivery. The PIN is a delivery proof for the vendor and a protection for the customer, not a secret that must survive an attacker with the customer's phone.

### 015. A strict Content Security Policy from a static export
**Status:** Accepted. **Where:** `scripts/csp.mjs`, `public/_headers`, ARCHITECTURE.md §10.

**Context.** A static export contains inline scripts and cannot use per-request nonces.

**Decision.** `yarn build` runs `next build`, then `scripts/csp.mjs`, which hashes every inline script in `out/**/*.html` and fills one real `Content-Security-Policy` header in `out/_headers`. It is a header, not a `<meta>` tag, because a meta tag ignores `frame-ancestors`. The policy is `default-src 'none'`, scripts from `'self'` plus hashes, `connect-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`. `style-src-attr 'unsafe-inline'` is allowed only because the barrier and a few grids set styles in attributes. One policy covers `/*`, because the 404 page can be served at any address.

**Consequences.** A bare `next build` skips the policy: always deploy with `yarn deploy:site`. A new third-party host (map tiles) needs adding in `buildCsp`. Geolocation is allowed for the page's own origin only.

### 016. Secrets handling
**Status:** Accepted. **Where:** `worker/.dev.vars` (git-ignored), ARCHITECTURE.md §6.

**Decision.** `TOKEN_SECRET` lives in `worker/.dev.vars` locally and as a Wrangler secret in production (`yarn wrangler secret put TOKEN_SECRET -c worker/wrangler.jsonc`). It is never committed, never in the client, and never pasted into chat, docs or commit messages. Logs record error messages only: never tokens, request bodies, phone numbers or gate codes. The D1 `database_id` is not a secret.

---

## Data

### 017. Three tables, with rules enforced by the database
**Status:** Accepted. **Where:** `migrations/0001_cards.sql`, `0002_leads_counts.sql`, DATA_MODEL.md §1, §2.

**Decision.** `cards` (one delivery), `vendor_leads` (opt-in), `daily_counts` (anonymous totals). The database itself refuses nonsense, as a safety net under the code: allowed statuses, field lengths, 13-digit phone numbers, a 2-hour window, latitude and longitude together or not at all, PIN of exactly four digits, attempts from 0 to 5, `DELIVERED` if and only if there is a delivery time and method, and a "no PIN" delivery must carry a reason. The status machine itself (who may move a card where) is in `shared/status.ts` as code.

**Consequences.** A direct database edit that breaks a rule is rejected, which is how a mistaken `UPDATE ... SET status='DELIVERED'` was caught. `yarn try:status` exists to set all the fields a status needs together (031).

### 018. Creating a pass is safe to repeat
**Status:** Accepted. **Where:** `worker/db/cards.ts`, `worker/routes/cards.ts`, `lib/client/newPass.ts`, BACKEND_CONTRACT.md §2.

**Context.** Phones on weak networks retry, and a lost reply must not create a second pass.

**Decision.** `POST /api/cards` carries a client-made `requestId`, which has a `UNIQUE` index. The insert is `INSERT ... ON CONFLICT(request_id) DO NOTHING`, followed by a `SELECT`. A new card returns **201**. A repeat returns **200** with the **original** card and links, whatever the new body says. Fields the client must not control (`status`, `deliveryPin`, `id`, `version`, `expiresAt`) are ignored. The body is limited to 4 KB. The opt-in and the daily count are saved after the card and can never lose it.

**Client rule.** The form reuses a `requestId` only while the details are unchanged. If the vendor edits anything after a failed send, a **new** `requestId` is used, because the server would otherwise return the old card and silently drop the edit. The browser gives up after 10 seconds and treats a failed fetch as offline.

### 019. `version` for edits, and `seen` never changes it
**Status:** Accepted. Used by `confirm` since T2.3; the vendor's edits follow in T4.x. **Where:** DATA_MODEL.md §3, BACKEND_CONTRACT.md §2, `worker/db/cards.ts`.

**Decision.** Every change except create, `seen`, deliver and growth sends the `version` it saw. A stale version returns `CONFLICT` with the fresh card, and nothing is overwritten. `POST /api/card/seen` (customer only) sets `buyer_seen_at` once, with `WHERE buyer_seen_at IS NULL`, and **does not** change `version` or `updated_at`.

**Why.** If a customer merely opening the link raised `version`, the vendor's next save would be rejected for no real reason. Putting the "first time only" rule in the SQL makes the database enforce it, so two simultaneous opens cannot both pass a check-then-write.

**`GET` never writes.** "Opened" is a separate `POST`, which the page sends once, and only while the tab is visible (029). Link-preview robots fetch pages before any person looks, and must not count.

### 020. Retention: windows, expiry and cleanup
**Status:** Accepted (cron built in T6.2). **Where:** `shared/windows.ts`, `worker/index.ts`, `worker/wrangler.jsonc`, DATA_MODEL.md §5.

**Decision.** A delivery window is always 2 hours, starts at most 14 days ahead, and must end in the future. `expires_at` is `window_end + 72h`, capped at `created_at + 21 days`. Expired cards are already rejected by `authorize`. An hourly Cron Trigger deletes them. Any window change sets `expires_at` again and clears the pending reschedule request.

**Consequences.** D1 Time Travel can still restore a deleted card for 7 days, and the privacy notice says so.

### 021. Vendor opt-in and anonymous counts
**Status:** Accepted. **Where:** `vendor_leads`, `daily_counts`, `worker/db/cards.ts`, `app/new/NewPass.tsx`.

**Decision.** The create form has an unticked box: "DropNod may message me on WhatsApp about new features." Ticking it stores the vendor's number in `vendor_leads` with `consent_version` `v2` (bump it if the wording changes). `daily_counts` holds anonymous totals per Lagos day, with no names or numbers.

**Since T6.2.** A link to `/privacy` sits under the box (048), and the number can be withdrawn (047). The sentence was shortened and the version raised in 049.

### 022. Phone numbers: Nigerian mobiles, stored one way
**Status:** Accepted. **Where:** `shared/phone.ts`.

**Decision.** Only Nigerian mobile numbers are accepted (`234[789][01]\d{8}`). Any common way of typing one is accepted, and **stored as 234XXXXXXXXXX**. Display is `0803 123 4567`. The form spaces numbers that start with 0 as they are typed (4-3-4, at most 11 digits) and leaves other forms (`+234…`, `234…`) exactly as typed. A Call button always also shows the number as text, because `tel:` fails in some in-app browsers (024).

**Reconsider if** vendors outside Nigeria appear.

### 023. Time is Lagos time, by arithmetic
**Status:** Accepted. **Where:** `shared/lagos.ts`, `worker/db/cards.ts` (`lagosDay`).

**Decision.** Lagos is fixed at UTC+1 all year, so every date, window and "today" is plain arithmetic in `shared/lagos.ts`, independent of the phone's time zone. Windows are the six 2-hour slots from 8AM to 8PM, with ended ones hidden. Whether a window has passed is decided with the server's `serverNow`, never the phone's clock. A greeting follows Lagos time of day: morning before noon, afternoon until 5PM, evening after.

**Consequences.** A phone set to another time zone still shows Lagos windows (tested). Daylight saving would break this, which does not apply to Lagos.

---

## WhatsApp and the browser

### 024. WhatsApp is the delivery channel, and its browsers were tested
**Status:** Accepted. **Where:** `docs/SPIKE_WHATSAPP.md`, DESIGN.md.

**Context.** The plan depended on links opening somewhere that can read the link fragment, use storage and ask for location.

**Decision and findings (T0.5, real phones).** WhatsApp chat, Status and business-message links all open in the phone's **default browser** on both iOS and Android, so storage, fragments and GPS behave as in Chrome or Safari. The only place that breaks anything is the **X app's browser**: it denies location immediately on both platforms, and `tel:` does not work on iPhone there. It also keeps its own storage, separate from the normal browser.

**Consequences for the design.** A GPS-denied message that suggests opening the link in the normal browser; a Call button that also writes the number as text; "Save my link" so a vendor who made a pass inside X can get it back; links are plain `https://wa.me/...` anchors, which keep working in in-app browsers where scripted `window.open` calls are often blocked.

### 025. The share panel and the message wording
**Status:** Accepted. **Where:** `lib/client/share.ts`, `components/SharePanel.tsx`, DESIGN.md.

**Decision.** After creating a pass the vendor sees three actions: **Send to customer** (primary), **Send to rider**, and **Save my link** (a WhatsApp message to the vendor's own number holding the private link). Each opens `https://wa.me/{number}?text=…` straight to the person if their number was given, or `https://wa.me/?text=…` so the vendor picks the contact. Links open in a new tab. A folded section shows all three links with Copy buttons, and if copying is blocked it selects the link and says "Press copy".

**Wording.** Short paragraphs, with the link alone on the last line:

```
Good afternoon Tunde.

Ada's Closet is sending your sneakers tomorrow, 2PM to 4PM.

Please confirm here:
https://…/c/#token
```

The greeting is chosen when the pass is created. Names are first names only. The day reads "today", "tomorrow" or "Fri 18 Dec". The rider message and the note to self follow the same layout.

**Why.** WhatsApp shows paragraphs well and a link on its own line is easy to tap. Messages are built by pure functions with tests (encoding of `&`, `#`, `%`, emoji and newlines, with and without numbers).

---

## Interface

### 026. The "Gate Pass" design direction
**Status:** Accepted. **Where:** DESIGN.md, DESIGN_DIRECTIONS.md, `app/globals.css`, `components/`.

**Decision.** The product looks like an estate gate pass: a card with dashed tear lines, a striped barrier that lifts on confirmation, and big verdict blocks. Type is Big Shoulders 800 for verdicts, times and codes, and Atkinson Hyperlegible 400 and 700 for text, both self-hosted (`next/font/local`, so the build needs no network). Icons are Phosphor, always imported with the `Icon` suffix from `@phosphor-icons/react/dist/ssr`. Copy is standard English: no Pidgin spellings. No gradients, glass, soft shadows, stock illustrations or emoji. Colour pairs measure at least 7.6:1. The design works for open streets and gated estates alike.

**Why.** Everything in it is something people in Lagos already recognise, and it is distinctive without needing assets.

### 027. Easy for anyone: sizes, text scaling, themes
**Status:** Accepted. **Where:** DESIGN.md §2, `app/globals.css`.

**Decision.** Targets are at least 56px tall. The type scale (16, 20, 30, 40, 64, 72, 96) is written in `rem`, so a larger browser text size scales everything; the page keeps 20px side padding so the text column does not shrink. Buttons in a row use `repeat(auto-fit, minmax(min(<rem>, 100%), 1fr))` so they stack at large text. Light and dark themes follow the phone, with explicit colours so neither is an afterthought. Movement stops under reduced-motion. Every card screen has loading, slow, offline, unavailable, conflict, rate-limited, server-down and window-passed states. The rule that the primary action is visible without scrolling is waived for `/new`, which is a long form.

**How it is checked.** Browser tests at 360px and at 200% text assert no sideways scroll; screenshots in light and dark were reviewed for each screen, and real iPhone and Android screenshots drove several fixes (028).

### 028. Form behaviour: live checks, our own tick and date box
**Status:** Accepted. **Where:** `app/new/NewPass.tsx`, `lib/client/newPass.ts`, `components/DateField.tsx`, `app/globals.css`, DESIGN.md.

**Decisions.**
- **Errors follow what is typed.** A box's error first appears when the person leaves the box (never mid-word), or for every box after pressing "Create pass". From then on it re-checks on every keystroke and disappears the moment the value is valid. Errors are **derived** from what is typed, not stored, so they cannot go stale. A server error on a box clears as soon as that box is edited. Messages say what to do ("Enter your business name.").
- **Our own tick box** (`.tick`). The browser's tick is drawn white on iPhone, which vanished on a light box in dark mode.
- **Our own date box** (`DateField`). The phone's date control stays for picking, invisible and laid over the box, so a tap opens the phone's calendar. The text shown is ours and always reads `Wed 30 Dec 2026`. Phones otherwise write dates in their own order (`12/31/2026` against `31 Dec 2026`) and place the text differently in the box; iPhone Safari also draws a bare date box as a small pill.
- **Phone spacing as typed** (022).
- **Uncontrolled inputs** read with `FormData`; `useSyncExternalStore` for saved vendor details and a 30-second clock, so the static page hydrates without a mismatch.
- **Saved on the device** (a convenience only): `dropnod:vendor` and `dropnod:passes` (up to 50, each with its private link), through helpers that never throw. If storage is blocked, the pass is still created and a notice tells the vendor to save their private link.

### 029. The customer pass screen
**Status:** Accepted. **Where:** `app/c/`, `components/CustomerPass.tsx`, `CardMessage.tsx`, `CodeBlock.tsx`, `lib/client/useCard.ts`, `lib/client/cardState.ts`, DESIGN.md.

**Decisions.**
- **One hook for all card screens.** `useCard(role)` reads the token from the address, loads `GET /api/card`, and returns loading, slow (after 5 seconds), unavailable, offline, timeout, server-down, rate-limited or ready. A genuine link for another role (the vendor's own link opened at `/c/`) is treated as unavailable and never rendered.
- **"Unavailable" never says why.** Forged, expired, deleted, replaced and wrong-role links all show the same message, matching the server (012).
- **The PIN appears only after confirming**, in large display type with "Give this to the rider only when you receive your parcel." This stops a customer reading the PIN out before saying yes. (Where it sits, and when it shows, changed in 033.)
- **`seen` is sent once, and only while the page is visible.**
- **Window passed** uses the server's time.
- **Loading skeleton** is built from measurements of a real awaiting pass (heading of three lines; the blocks changed in 033), in `rem`, so the blocks sit where the real ones will and the page does not jump. A pass with a longer heading, no rider or a PIN block still ends at a different height, below the first screen.
- **The barrier sits inside the card's side margins** on the pass and the not-found page (removed from the create page in 033), with the same 16px gap under it, so it never touches the border.
- The Yes button arrived in T2.3 (032). The location details and GPS arrived in T2.4 (034); the new-time button arrived in T4.3 (040).

---

## Process

### 030. How the work is done: one task, one patch, tests that can fail
**Status:** Accepted. **Where:** BUILD_PLAN.md, the whole repo.

**Decisions.**
- **One task at a time.** Each task is classified (logic, UI or mixed), planned in a few lines, agreed, built, then handed over with how to run it, its risks and a commit message. Joshua ticks the box in BUILD_PLAN.md himself.
- **Docs move with the code.** When code changes, REQUIREMENTS, ARCHITECTURE, DATA_MODEL, DESIGN, BACKEND_CONTRACT, BUILD_PLAN and UI_SLICES are updated in the same patch, so they never disagree with the code.
- **Delivered as patch files** made with `git diff --binary`, applied with `git apply`, and committed by Joshua. **No commit lists Claude as author or co-author.** Dependencies are added with `yarn add`, never inside a patch.
- **Tests that can fail.** Security rules are tested by deliberately breaking the code and watching tests fail (loosen a phone rule, leak the PIN, let `GET` write, remove `IS NULL`). A test that has never failed has not proved anything.
- **Checked on real code, not only in theory.** Each task is verified on a fresh archive with the patch applied (typecheck, lint, tests, build), and UI work is driven in a real browser against the real local Worker, in light, dark, 360px and 200% text.
- **Say what was not verified.** Real phones, other browsers, Node 26 and deployed behaviour are listed each time they were not tested.
- **Understand before committing.** For backend tasks Joshua asks for a plain-language walkthrough and a short quiz before committing.

---

### 031. Development-only tools never reach production
**Status:** Accepted. **Where:** `lib/client/cardState.ts` (`demoState`), `lib/client/useCard.ts`, `scripts/`.

**Decision.** To look at screens that are hard to reach, there are two development aids. `yarn try:status <STATUS>` sets the newest local card to a status, with the fields that status requires (`--place`, `--passed`, `--future`, `--note-only`), and touches only the local database. `/c/#demo-offline` and its siblings show message and loading screens, but only when `NODE_ENV` is not `production`, so the compiler removes them from the built site (checked by searching `out/`). `yarn try:create` and `yarn try:card` exercise a running API, and `yarn try:card` prints the private links of the card it makes.

---

## Added later

### 032. One-tap confirm
**Status:** Accepted (T2.3). **Where:** `worker/routes/card.ts`, `worker/db/cards.ts` (`confirmCard`), `worker/lib/body.ts`, `lib/client/confirm.ts`, `components/CustomerPass.tsx`, BACKEND_CONTRACT.md §2, DESIGN.md.

*Partly replaced by 052 (the customer’s message to the seller, and the rider’s reason line).*

**Context.** The customer's yes is the first real change a link-holder can make. It must be safe to repeat, must not overwrite what the vendor changed meanwhile, and must not wipe place details that T2.4 will save.

**Decision.**
- `POST /api/card/confirm` is for the customer link only. A tap sends just `{ version }`. The same endpoint will carry the place details in T2.4.
- **One `UPDATE` decides.** It only matches if the `version` is still the one the customer saw, the status is still `AWAITING_BUYER` or `CONFIRMED`, and the window is still ahead. If nothing matched, the card is read again to say why: a newer `version` is `CONFLICT` (with the fresh card, nothing saved), anything else is `NOT_ALLOWED`.
- **`COALESCE(new, old)` on every place field**, so a field that is not sent keeps its saved value. Empty text boxes count as not sent.
- **A repeat yes is not an error.** Already confirmed with no new details returns the current card unchanged and does not move `version`. Two taps at once both end with the confirmed card.
- **No yes for a time that is over.** The window must not have ended. The screen hides the button then, and the server refuses it too.
- **Nothing animates before the server says yes.** Then the barrier lifts (600ms); with reduced motion the final state shows at once. There is no stamp (removed at the owner's request after seeing it on a phone).
- **Failures are plain notices and the button stays**, because nothing was saved.
- **The WhatsApp message to the vendor is optional and lives in the vendor's contact, with Call.** (The header and button wording below changed in 033.) Vendors have no other way to be told until their own screens exist, so the button stays, but it is not presented as a step: the pass is already confirmed. The message names the pass number. The header reads "No. KY3F" so it is not confused with the PIN. The heading on a confirmed pass is "Delivery confirmed" (049). The awaiting sentence carries the time window (the When block is below the Yes button, and small phones must see the button without scrolling); the confirmed sentence does not, because the When block is right under it. Name boxes on `/new` ask the phone for capital letters (`autoCapitalize="words"`); names are shown as typed, because changing the case of a business name can break brands like iPhone Hub (found in review of the first phone screenshots).
- **One shared body reader** (`worker/lib/body.ts`: 4 KB limit, JSON, Zod, field errors) is used by create and confirm, so later routes cannot forget a check.

**Alternatives.** Allowing a yes after the window passed (rejected: misleads the rider); an error for a repeat yes (rejected: a second tab or a retry is normal on bad networks); a separate endpoint for place details (rejected: one confirm that carries optional details means a customer who leaves halfway has still confirmed).

**Consequences.** The rule that the screen shows the PIN only after yes is still enforced by the screen, not the API (the customer's own link receives the PIN in every status). If that ever needs to be a server rule, change `toCustomerCard`.

**Reconsider if** vendors want to confirm on a customer's behalf, or confirming needs more than one step.

### 033. One fact, once: the decluttered customer pass
**Status:** Accepted (design review after T2.3). **Where:** `components/CustomerPass.tsx`, `CodeBlock.tsx`, `app/new/NewPass.tsx`, `SharePanel.tsx`, DESIGN.md.

*Some wording or layout quoted below was changed by 049 and 050. Where they differ, 049 and 050 hold.*

**Context.** On a phone the delivery PIN sat below When, From and Your rider, although it is what the customer needs with the rider at the door. Day, time, vendor and phone number were each written twice.

**Decision.**
- **Day and time live in the header.** The separate When block is gone, except that a requested new time shows the old one as a single line under it.
- **The PIN takes the Yes button's place,** straight under the barrier. No Copy button: it is read out.
- **The PIN is hidden while a new time is requested,** because the server does not accept a PIN delivery from that status.
- **Each number is written once,** with "Call" (and "WhatsApp" for a confirmed vendor) under it.
- **A time that is over changes the heading,** so the pass neither asks a question with no button nor promises a past time. A confirmed customer keeps the PIN, since riders run late. The WhatsApp message then asks whether it is still coming, instead of saying "I have confirmed".
- **Finished passes** show the header, barrier and vendor only.
- **Screens say "delivery pass".** `/new` is headed "New delivery pass"; the "visitor's pass" idea stays a design metaphor.
- **`/new`** has no barrier, and after creating, the green box is the only heading.

**Consequences.** An awaiting customer still cannot see the PIN until they tap Yes, and cannot tap Yes after the window ends, although a rider could once deliver with a PIN from the awaiting status (changed in 036: only a confirmed pass can be delivered with a PIN). Decided with T3.1: the PIN stays hidden until the customer says yes (035).

**Reconsider if** real customers cannot find the time or the rider's number.

### 034. Where the rider stops: replace only, weak GPS
**Status:** Accepted (T2.4). **Where:** `lib/client/location.ts`, `lib/client/details.ts`, `components/DirectionsBlock.tsx`, DESIGN.md.

**Context.** The place details use the confirm endpoint (032), which keeps any field that is not sent. A rider trusts a map pin, and the accuracy of a GPS reading is not stored.

**Decision.**
- **Details can be replaced, not removed.** An empty box counts as "not sent". Clearing a field would need a contract change.
- **A reading worse than 100 m is "weak".** It is attached only if the customer chooses to use it.
- **Worse than 1 km, or with no accuracy, cannot be used at all.** It is a network or IP guess. Distances read "300 m" or "50 km".
- **The header has a "Next" button** (the barrier keeps its full size), because phone screenshots showed the form hidden below the first screen. It scrolls by script: a `#` link would overwrite the token.
- **The browser gives up on location after 30 seconds,** because its own timeout does not count the permission question.
- **The form comes after the PIN and folds to a summary once saved,** so it does not bring back the clutter removed in 033.
- **Component tests use Testing Library with jsdom,** set per test file. End-to-end tests wait for slice 7.
- **An all-empty save is never sent,** since the server would answer it as a repeat yes.
- **A conflict whose card already holds everything sent counts as saved:** an earlier try got through and its reply was lost.

**Consequences.** A wrong gate code or pin stays until it is overwritten.

**Reconsider if** customers need to remove a location, or riders are sent to the wrong place.

### 035. The rider pass: verdict first, check again on return
**Status:** Accepted (T3.1). **Where:** `components/RiderPass.tsx`, `ContactBlock.tsx`, `lib/client/useCard.ts`, DESIGN.md.

*The rider now has the seller’s number (051).*

**Context.** A rider glances at the screen outdoors and may keep the tab open for hours.

**Decision.**
- **A time that is over reads "CALL FIRST",** never "GO".
- **With no customer number, the rider is told to ask the vendor.** The rider's card does not carry the vendor's number, and the contract is unchanged.
- **The card is loaded again when the tab returns or the phone reconnects,** so a cancellation or new time is not missed. A failed check keeps the old card and says it may be out of date.
- **Finished passes show no directions or numbers.** This is a screen rule; the Worker still sends the fields.
- **The map is a plain Google Maps link:** no key, no map in the page, nothing new in the security policy.
- **The customer's PIN stays hidden until they say yes,** and (036) a PIN delivery is only allowed once they have.

**Consequences.** A customer who never answers has no PIN to give. The delivery slices (T3.2, T3.3, T4) must give the vendor or rider another way to close such a pass. A rider with no customer number has no way to reach the vendor either, because the rider card has no vendor number: adding one is a contract change to decide in a later slice.

**Reconsider if** riders arrive on stale verdicts, or unanswered customers are common.

### 036. Delivering with the PIN: spend the try first
**Status:** Accepted (T3.2). **Where:** `worker/db/cards.ts` (`spendPinAttempt`, `markDeliveredWithPin`), `worker/routes/card.ts`, `shared/status.ts`.

**Context.** Five wrong tries must lock a pass even when many guesses arrive at once, and a rider on a poor network will retry.

**Decision.**
- **A try is spent before the guess is compared.** One `UPDATE` adds a try only while fewer than five are used and hands back the real PIN and the count. Comparing first and counting after would let parallel guesses all be checked. The cap sits in the `WHERE`, so it holds however the requests interleave; a database `CHECK` caps it again underneath.
- **A second `UPDATE` delivers,** and re-checks that the pass is still confirmed and the rider link current, in case the vendor cancelled or swapped riders between the two.
- **Only a confirmed pass can be delivered with a PIN.** The customer sees the PIN only after saying yes (035), so on an awaiting pass it could only be guessed. A customer who has not answered taps yes at the door and reads the PIN out.
- **The same PIN again after it worked is a success** that spends nothing, so a retry after a lost reply does not show an error for a delivery that went through. A different PIN on a delivered pass is `NOT_ALLOWED`.
- **A late rider can still deliver.** The window does not matter, only that the pass has not expired.
- **The route checks first, and the SQL checks again.** The checks in the route give fast, clear answers; the same rules inside the `UPDATE`s are what hold when the pass changes in between.
- **No rate limiting here.** It arrived in T7.2 (058); the five-try lock is the exact limit.

**How it is checked.** Tests run the real SQL, including 20 guesses at once, and the two updates are tested on their own. Ten deliberate breakages (no cap in the SQL, no cap in the route, no status check, no rider check, no expiry check, comparing before spending, a response that leaks the PIN, and more) each made a test fail. Twenty parallel requests to a local Worker and database also checked exactly five.

**Consequences.** A locked pass can only be closed by the vendor (T4.x), or reopened for a new rider by swapping the rider (039). The PIN proves the rider was given the code, not that the right parcel was handed over (REQUIREMENTS).

**Reconsider if** riders are locked out by honest typing mistakes (a limit of five is tight), or the real database lets more than five through.

### 037. The rider PIN entry: never show success on a guess
**Status:** Accepted (T3.3). **Where:** `lib/client/deliver.ts`, `components/PinEntry.tsx`, `components/RiderPass.tsx`, DESIGN.md.

**Context.** A rider at a door, on a poor network, is told "delivered" or "not delivered" and the vendor and customer act on it.

**Decision.**
- **Success is shown only for a 200 whose card is a rider card with status DELIVERED.** Offline, a timeout, a server error and a 200 that is not delivered are all "not yet recorded", with the digits kept. A timeout may have been saved, so it is never called a failure either. The retry is safe because the same PIN again after it worked is a success (036).
- **The phone's own number keyboard, no custom keypad.** One box, digits only, leading zeros kept. A custom keypad would break paste and accessibility.
- **Nothing is sent until the button is pressed.** An auto-submit on the fourth digit would spend one of five tries on a typo. The client also checks "four digits" with the same schema as the Worker, so a typo is never sent.
- **A wrong PIN clears the box; a failure to reach the server keeps it.** A wrong PIN kept in the box invites resending it.
- **The box keeps focus when the button is pressed.** An iPhone shows its keyboard only for a focus made inside the tap, and focusing after the answer arrives left the box without one. So the button does not take focus, the box is focused again inside the tap, and it is not read-only while checking (typing is ignored instead). Checked in a desktop browser, and on an iPhone on 28 December 2026.
- **Order depends on the verdict.** On GO the PIN comes before the customer's contact; when the verdict says to call first, the contact comes first.
- **Locked says "Ask {vendor} to confirm the delivery",** with no number: the rider response carries no vendor phone on purpose (DATA_MODEL). The rider already works for the vendor and reaches them outside the app.

**Consequences.** A locked pass can only be closed by the vendor (T4), or reopened for a new rider by swapping the rider (039). A rider who opens the link on a pass that is still awaiting sees no PIN block, so they must ask the customer to tap yes first (036).

**Reconsider if** riders cannot find the PIN block, or honest typing mistakes lock passes.

### 038. The vendor's pass: read first, one verdict, share again
**Status:** Accepted (T4.1). **Where:** `components/VendorPass.tsx`, `VerdictHeader.tsx`, `StaleBar.tsx`, `ShareButtons.tsx`, `app/v/`, DESIGN.md.

*Some wording or layout quoted below was changed by 049 and 050. Where they differ, 049 and 050 hold.*

**Context.** The vendor needs to see at a glance what is happening with a delivery, and to send its links again, before the controls (rider, new time, cancel, close without a PIN) exist.

**Decision.**
- **The page is read-only plus "Send again".** The controls come in T4.2 to T4.5. Until T4.4 a vendor sees a new-time request but cannot answer it in the app, and until T4.5 a locked PIN says only the vendor can close the pass but offers no button to do it.
- **One verdict, in the vendor's words.** Eight states, not five: time over (nobody answered, or confirmed but not delivered), a locked PIN (which outranks a time that is over) and a delivery closed without the PIN (labelled, with its reason) get their own.
- **The header and the "may be out of date" bar are shared with the rider screen,** and the send buttons are shared with the screen after creating a pass, so the WhatsApp messages and the look exist once.
- **"Opened" means the customer opened their link,** shown as "Not opened yet." or the time, and only while the delivery can still happen.
- **"Send again" shows only on an open pass,** with no "Save my link": the vendor is already on their link.
- **The time is shown once** in the header, and a new time has its own block.
- **The page asks again when the tab returns,** because a vendor will wait for the customer's yes.

**Consequences.** The vendor's links are built from the page's own address, so they work on any host. `/v/` without a `#` stays "unavailable" until the logbook.

**Reconsider if** vendors cannot find the number to call or the opened time, or the page is too long on a phone.

### 039. Adding and swapping the rider: replace only, a new link, fresh PIN tries
**Status:** Accepted (T4.2). **Where:** `PUT /api/card/rider` (`worker/routes/card.ts`, `swapRider` in `worker/db/cards.ts`), `lib/client/rider.ts`, `components/RiderBlock.tsx`, BACKEND_CONTRACT, DATA_MODEL §3, DESIGN.md.

**Context.** The vendor must be able to put a rider on a pass, or change the rider, at any time before the delivery is closed. The old rider must lose access at once.

**Decision.**
- **Replace only.** The endpoint needs a name and a number and never clears the rider. Taking a rider off with no replacement is not built: the vendor can swap, and a pass with no rider is the state a pass starts in.
- **Adding and swapping are the same call,** and both bump `rider_version`. So the first rider on a pass also kills the rider link made when the pass was created, if the vendor had already shared it. The screen must tell the vendor to send the new link.
- **The new link comes back in the answer,** inside the vendor card, so the screen can offer "Send to {rider}" with no second request. After a save that offer is a block of its own above the rider's contact, before "Call": a swap is not finished until the new rider has the link (on the first screenshots it sat under "Call" and was easy to miss).
- **A swap resets `pin_attempts` to 0.** The tries belong to the rider who made them. Without a reset a new rider on a locked pass is locked at once and the verdict names a rider who never tried (DESIGN.md, "{rider} used all 5 tries"). The vendor chose this rider, and will be able to close a pass without the PIN (T4.5), so the reset gives away little.
- **The same person entered again is still a swap.** It is a way to replace a link that leaked.
- **No confirm dialog.** `Dialog` is for cancel and delete only (DESIGN.md). When a rider is already on the pass, the form itself warns that they lose access when the vendor saves (a "warning line", a new pattern in DESIGN.md), the button names them ("Replace Musa"), and "Keep Musa" goes back. Adding the first rider carries no warning. The boxes start empty: a swap is a different person.
- **A lost reply is not an error.** A retry with the old `version` gets `CONFLICT`, and when that card already holds the rider that was sent, the client treats it as saved (as with the customer's directions).

**Consequences.** A locked pass can be reopened for a new rider by swapping (this amends the "only the vendor can close it" lines in 036 and 037).

**Reconsider if** vendors swap riders by mistake and need an undo, or a way to take a rider off is asked for.

### 040. Asking for a new time: a request and not a change, and a repeat is not an error
**Status:** Accepted (T4.3). **Where:** `POST /api/card/reschedule` (`worker/routes/card.ts`, `requestReschedule` in `worker/db/cards.ts`, `worker/lib/windowMessage.ts`), `lib/client/reschedule.ts`, `components/RescheduleBlock.tsx`, `components/WhenPicker.tsx`, BACKEND_CONTRACT, DATA_MODEL §3, DESIGN.md.

**Context.** A customer who cannot take the delivery at the set time must be able to say so, the rider must stop at once, and the vendor decides what happens next (approve, decline or set another window, T4.4).

**Decision.**
- **A request, not a change.** The status becomes `RESCHEDULE_REQUESTED` and the ask is stored in `reschedule_start` and `reschedule_note`. The pass's own window and expiry do not move. Only the vendor's answer (T4.4) changes the window and clears these two fields.
- **A time, a note, or both,** at least one. Both fields are written as sent, so a new request never keeps part of an earlier one.
- **The time asked for is checked like a new pass:** not over, within 14 days, with the same messages (now in one place, `windowMessage.ts`). The pass's own window is not checked: a customer whose time has passed can still ask. The screen only offers the button before the time passes. After that it says to ask the vendor, with WhatsApp.
- **Allowed from awaiting and confirmed,** as the status table says. A confirmed customer who cannot make it can stop the delivery, even with the rider on the way: that is the purpose (the rider sees DO NOT LEAVE, and a PIN delivery is refused).
- **A pending request cannot be changed.** From `RESCHEDULE_REQUESTED` a different request gets `NOT_ALLOWED`. The customer can reach the vendor on WhatsApp. This is not in the contract and was chosen to keep the status table as it is.
- **The same request again is success.** A retry after a lost reply or a second tap gets the pass as it is, and the version does not change again (as `confirm` does). The server decides this, so any client gets it. A different request from an out-of-date screen gets `CONFLICT` with the fresh card, or `NOT_ALLOWED` when it arrives after the first one was saved. The screen reloads in both cases.
- **The button and the form.** "I need a new time" is a secondary button under "Yes" while awaiting, and in its own block under the directions once confirmed (the PIN and the rider's stop come first). It is not offered after a request, once the time has passed, or when the pass is finished. The form asks for a day and a window as `/new` does (`WhenPicker`, which copies that logic: `NewPass` was not changed, and could use it later), with nothing chosen at first. The way out is "Go back", not "Cancel", which could be read as cancelling the delivery. The message box is "Message for {vendor}", not "Note": a confirmed pass already shows "Note for the rider" on the same screen, and two "Note" boxes were confusing.
- **What each role sees:** the customer's card and the vendor's card hold the time and the note. The rider's card holds the status only. The customer's screen already hides the PIN while a new time is requested.

**Consequences.** One tap from a customer stops a delivery, and only the vendor can restart it. Asking for the same time as the pass already has is allowed and is not special-cased.

**Reconsider if** customers need to change a request they have already sent, or vendors get requests for times that cannot work (for example outside the hours they deliver).

### 041. The vendor's three answers: stale screens first, a window the pass can live to see
**Status:** Accepted (T4.4). **Where:** `POST /api/card/reschedule/approve`, `POST /api/card/reschedule/decline`, `PUT /api/card/window` (`worker/routes/card.ts`; `approveReschedule`, `declineReschedule`, `changeWindow` in `worker/db/cards.ts`; `lifetimeCoversWindow` and `WINDOW_MESSAGES.TOO_OLD` in `shared/windows.ts`), BACKEND_CONTRACT, DATA_MODEL §3. The screen for them is ADR 042.

*Some wording quoted below was changed by 049. Where they differ, 049 holds.*

**Context.** The customer's request (040) stops the delivery. The vendor must be able to say yes to the time, say no, or choose another time, and none of these may overwrite a newer change or leave a pass that is deleted before its window.

**Decision.**
- **Three endpoints, one `UPDATE` each,** with the status moves taken from `shared/status.ts` (`approveReschedule`, `declineReschedule`, `changeWindow`) and the guards repeated in the SQL (`version`, and the statuses allowed), as for the rider swap (039).
- **The time to approve comes from the saved request.** The approve body is `{ version }` and nothing else is read, so a vendor link cannot approve a time the customer never asked for. The `UPDATE` also checks that the saved time is the one it was given.
- **A stale `version` is answered before anything else.** `CONFLICT` with the fresh card wins over `NOT_ALLOWED` and over a field error, so an old screen always learns what changed. This is also why a repeated "change window" is `CONFLICT` and not "that is the time already set".
- **A repeat is `CONFLICT`, not success.** This follows the rider swap (039) and not `confirm` or `reschedule` (032, 040): those are the customer's one-tap actions, and the vendor's screen already treats a `CONFLICT` whose card holds its answer as saved.
- **Approve confirms; decline and a new window go back to awaiting,** as the status table says. A customer who had confirmed and is declined must say yes again, and the rider is held until they do. The table was followed as written; the cost is a second tap for the customer.
- **A note-only request cannot be approved** (`NOT_ALLOWED`): there is no time to put in. The vendor declines it or sets another window. This is not in the original contract.
- **A time that has passed since the customer asked is refused** with `INVALID_INPUT` and `fields.windowStart`, using the words for a new pass, so the screen can say why instead of "reload".
- **A window the pass would not live to see is refused.** `expires_at` is capped at 21 days from creation (020), so an old pass moved far ahead would be deleted before its window and its links would die. A move is refused when `expires_at` would not fall after `window_end` (`TOO_OLD`: "This pass is too old for that time. Pick a sooner time, or make a new pass."). Only a pass made about a week or more earlier can hit this. The 21-day cap itself was not changed.
- **Moving a pass to the time it already has is refused** (`SAME`), as the customer's request is. It would otherwise take back a confirmed customer's yes for nothing. To turn down a request, decline.
- **No daily count** is written: the counts are the customer's first open and response, and the delivery.

**Consequences.** `PUT /api/card/window` is the only way a window moves after creation, and it always asks the customer again. A vendor who wants to keep a confirmed customer's yes has no way to do it.

**Reconsider if** vendors approve a time and then have to ask the customer to tap yes again (a "keep their yes" choice), or the `TOO_OLD` refusal turns up in real use.

### 042. The vendor's answer screen: plain words, no dialog, the customer told next, one form
**Status:** Accepted (T4.4). **Where:** `components/AnswerBlock.tsx` (`AnswerBlock`, `ChangeTimeBlock`, `AnswerFollowUp`), `components/MoveTimeForm.tsx`, `lib/client/vendorAnswer.ts`, `newTimeMessage` in `lib/client/share.ts`, wired in `components/VendorPass.tsx` and `app/v/VendorScreen.tsx`. DESIGN.md "`/v/#` as built in T4.4".

**Context.** The three endpoints of 041 need a screen. The vendor is often on a phone and answering a customer who is waiting. The Worker cannot message anyone, so nobody learns of an answer unless the vendor tells them.

**Decision.**
- **The buttons say what happens to the pass, not the API's words:** "Approve this time", "Set another time" and "Keep the old time". "Keep the old time" is the decline: the customer's request is cleared and the pass returns to awaiting, so the line under the buttons says the customer needs to say yes to it.
- **No confirm dialog.** `Dialog` stays for cancel and delete. A warning line sits in the form ("{customer} will be asked to say yes to the new time."), and every button names its result, as for the rider swap (039). Approve is one tap: the customer asked for that time.
- **A request with only a note has no Approve**, and "Set another time" becomes the solid button. The server would refuse it (041); the screen does not offer it.
- **One form, two doors.** "Set another time" opens inside the request block, which stays on screen so the vendor can still see what was asked. "Change time" is the same form for a pass with no request. Its button sits in the customer's block after Call, as "Change rider" sits in the rider's: the time is agreed with the customer, and a block with only a button looked lost (see Changes of mind). It carries no time of its own, because the header already says it once. A request with only a note is titled "Their request", because "Time they asked for" over a note and no time reads wrong.
- **The next step comes first.** After any answer, a block above the rest says what holds now and offers a solid "Send to {customer}", as after a rider swap. The customer is the one who must act: for "Keep the old time" and "Set another time" the pass is waiting for their yes again. Its state lives in `VendorPass`, not in the answer block, because the answer block disappears as soon as the card stops being a request.
- **The next step does not outlive what it says.** It goes away when the vendor opens a form, and when the pass is read from the server again (`refreshed` in `useCard`: the tab coming back into view, the phone reconnecting, or "Check again"). The customer may have answered by then, and the block would be showing something old. The vendor's normal path (tap "Send to {customer}", come back from WhatsApp) ends with it gone, with no button to dismiss it. A check that fails does not remove it, since the old card is still on screen.
- **The rider line says "Your rider’s link still works."** and nothing about sending: a line saying "nothing to send" directly above a button saying "Send to" was a contradiction. The block's first line also no longer tells the vendor what to do ("Tell Tunde"): the button says it.
- **The WhatsApp message is its own (`newTimeMessage`), in three versions.** The existing customer message says "is sending your {item} {when}. Please confirm here", which would ask someone to confirm a time that is already confirmed, and would not say the time is new.
- **The rider is not messaged.** Their link still works and their page asks for the pass again when the tab returns. The follow-up says so, and, unless the time was approved, that they will see the pass is waiting for the customer.
- **A lost reply counts as saved** when the fresh card already holds what was sent (the same rule as the rider swap, 039): approve (`CONFIRMED` at the requested time, no request), keep (the old time, no request) and set (the new time, no request).
- **When the pass changed under the vendor, nothing typed is kept.** Unlike the rider form, the block an answer lives in can disappear when the status changes (an approve on a request that was already declined), so the screen shows the newer pass with a notice above ("This pass changed while you were looking. Check it, then try again.") and the vendor answers again.
- **A timeout says "It may not have saved. Try again."** The rider form says "was not changed" after a timeout, which a timeout cannot promise. This is deliberate, and the rider copy was left alone.

**Consequences.** A vendor can tell a customer nothing and the customer still sees the new state the next time they open their link. The three answers are stacked at full width and 56px tall, as every button is. `VendorPass` now holds a little state.

**Reconsider if** vendors often approve without sending the message (make the send part of the answer, or add a prompt), or "That pass is too old for that time" turns up often (offer to make a new pass from this one).

---

### 043. Closing a pass: cancel, delivered without the PIN, delete
**Status:** Accepted (T4.5). **Where:** `POST /api/card/cancel`, `POST /api/card/delivered-no-pin`, `DELETE /api/card` (`worker/routes/card.ts`; `cancelCard`, `markDeliveredNoPin`, `deleteCard` in `worker/db/cards.ts`), `noPinSchema` in `shared/schemas.ts`, `lib/client/vendorClose.ts`, `components/CloseBlock.tsx`, `components/Dialog.tsx`, BACKEND_CONTRACT, DATA_MODEL §3, DESIGN.md (`/v/#` as built in T4.5).

*Some wording or layout quoted below was changed by 049 and 050. Where they differ, 049 and 050 hold.*

**Context.** Some passes can never close the usual way: a locked PIN (036), a customer who never replies (037), a delivery that is called off, or a pass the vendor simply wants gone. Only the vendor can end these, and each ending is final or erases data, so each must be exact, and a closing without the PIN must be honest about it.

**Decision.**
- **Cancel and no-PIN delivery are one `UPDATE` each,** with the status moves taken from `shared/status.ts` (`cancel`, `deliverWithoutPin`) and the guards repeated in the SQL (`version`, and the open statuses), as for the rider swap (039) and the answers of 041. The SQL alone refuses to touch a finished pass, so two requests that race cannot change a pass twice.
- **A stale `version` is answered first,** with `CONFLICT` and the fresh card, before the status check (041). A vendor whose screen shows an open pass that the rider has just closed is told it changed, not that the action is gone.
- **A repeat is `CONFLICT`, not success,** as for 039 and 041. The screen counts it as saved when the fresh card already holds the answer (cancelled; delivered without the PIN with this reason).
- **Both clear the customer's request for a new time.** The contract did not say. Without it a cancelled or closed pass would still carry a request, and the serializers return `reschedule` whenever either field is set.
- **The reason is required, trimmed and at most 200 characters,** checked before anything else and refused in plain words ("Say why you are closing this without the PIN."). The schema's default "Required" is not the voice of the product (DESIGN.md §7). The reason, the time and `delivered_via = 'NO_PIN'` are written in the same `UPDATE`, which the table's `CHECK`s demand.
- **The label is the vendor's alone.** The vendor's card carries `delivered.via` and the reason (038); the customer and the rider see a plain DELIVERED, as the contract's serializers were already written. The reason is the vendor's own note to themselves, not a message to the customer.
- **A no-PIN close is not counted** in `daily_counts.delivered`, which counts deliveries the PIN really closed.
- **The rider is stopped, not told.** After a cancel or a no-PIN close, `deliver` gives `NOT_ALLOWED` and spends no try (the status is no longer confirmed). The rider's page shows the new state when it next asks (035). Nobody is messaged: the Worker cannot, and the vendor can already reach both.
- **Delete works in any status.** One `DELETE` that only matches the version the vendor saw. The answer is `{ "deleted": true }`. All three links stop working at once, the vendor's too, so a retry after a lost reply is `GONE` and the screen counts that as deleted. A pass that expired before the retry is also `GONE`, and says the same: either way it is gone.
- **Deleting an open pass leaves the customer and the rider on "This link is not working",** with no word of why. The screen must warn the vendor first, and point to Cancel, which tells them.
- **The calls reuse the outcomes of `vendorAnswer.ts`** (`saved`, `changed`, `reload`, `invalid`, `failed`); a delete has its own, since it has no card to show (`deleted`).
- **Every one of the three asks first, in a `Dialog`.** 042 kept the answers free of dialogs because they can be corrected; these cannot. The no-PIN close is a form in a dialog (the reason box), so `Dialog` is now "for ending a pass", not "for cancel and delete only" (DESIGN.md amended). The safe button takes focus in the cancel and delete dialogs, so Enter does not end a pass by accident; the reason box takes focus in the other. Esc and a tap outside close a dialog unless a send is under way.
- **The block sits last, except when the PIN is locked.** A locked pass can only be closed by the vendor (036), so "Close this pass" moves up under the barrier and "Mark as delivered" is the solid button. Delete is a block of its own, always last, on open and finished passes alike, so the two ways of ending a pass do not look like one choice. It is an outlined button: on an open pass two solid red buttons in a row weighed the page down, and the rarest action should be the quietest. The dialog's confirm button is the solid red.
- **A deleted pass is its own end state** ("Pass deleted"), not "This link is not working": the vendor chose it, and the unavailable screen would read as a fault. It stays after the tab comes back into view.
- **Focus goes to the new verdict** after a cancel or a no-PIN close, as after a rider's delivery, since the pressed buttons have gone.

**Consequences.** A vendor can end any pass, but never revive one. A delivery closed without the PIN looks the same to the customer as any other, which is honest about what happened (the parcel arrived) and silent about how the vendor learned of it. The rider's old PIN attempts on a pass closed without the PIN are kept, not cleared.

**Reconsider if** vendors delete open passes by mistake and the customer is left confused (make Delete only available once the pass is finished), or customers ask whether the PIN was used (show them the label), or vendors forget to tell the customer and rider after a cancel (offer a message, as after an answer in 042).

### 044. Saved passes: check on read, forget on delete
**Status:** Accepted (T5.1). **Where:** `lib/client/storage.ts`, `app/v/VendorScreen.tsx`.

**Context.** The logbook (T5.2) will turn saved entries into links. What sits in `localStorage` can be old, damaged or edited by hand, and a private link should not stay on a device after its pass is deleted.

**Decisions.**
- **Every field is checked on read.** A bad entry is dropped and the good ones stay. Dropped entries are gone for good at the next save or removal.
- **Only `/v/#…` is a link.** Another site or a `javascript:` address is never returned.
- **Deleting a pass removes it from the device.** If storage refuses, the screen still says "Pass deleted".
- **A removal has three answers** (`removed`, `not-saved`, `failed`), so the logbook can tell "nothing to do" from "could not".
- **A save counts only if the same text can be read back.**

**Consequences.** A change to the shape of `SavedPass` or to the link format must keep old entries readable, or they disappear from the logbook.

### 045. The logbook: what it shows, its order, and when a saved pass is removed
**Status:** Accepted (T5.2). **Where:** `lib/client/logbook.ts`, `useLogbook.ts`, `components/Logbook.tsx`, `app/v/VendorScreen.tsx`.

**Context.** The device holds up to 50 saved passes. The server holds their real state, and deletes them after they expire.

**Decisions.**
- **One `GET /api/card` per saved pass, six at a time.** No new endpoint: the server never learns which passes belong together.
- **Shown: today and upcoming, plus older passes still open**, which the vendor still has to close.
- **Order:** new time asked for, PIN locked, open passes still to come, open passes whose time has passed, then delivered and cancelled; earliest window first in each group. *(Passed passes were mixed in with the other open ones at first, so a busy seller had to scroll past old rows to reach today's. A new time asked for, or a locked PIN, stays on top even when its time has passed. A pass that could not be checked stays with the ones still to come, since the saved time may be out of date.)*
- **A saved pass is removed only on a 404 with `GONE`** (or a link too malformed to open). Offline, timeout, rate limit, server errors and any other answer keep it, so a broken deploy cannot empty the list.
- **A pass that could not be checked is still listed**, from what the device saved, and is never filtered out.
- **Blocked storage is its own result**, not an empty logbook.
- **Badges reuse the vendor verdict's words and colours**, so a row never disagrees with its pass.
- **"All deliveries" is a link to `#`**, not to `/v/`: nothing reloads, so it works on a poor network.
- **The last list and scroll position are kept in memory**, so Back from a pass does not blank to a skeleton. A reload starts fresh.
- **The list is checked again on tab return and reconnect**; a check that does worse does not replace what is on screen.

**Consequences.** Removal is only as safe as `GONE`: changing `TOKEN_SECRET` makes every saved link `GONE`, and the next visit clears the list. The saved `windowStart` is not updated after a new time, so an unchecked row can show the old time.

### 046. The landing page: readable with no context, an example pass, the typed name carried over
**Status:** Accepted (T6.1). **Where:** `app/page.tsx`, `components/PassPreview.tsx`, `lib/client/draftName.ts`, `app/new/NewPass.tsx`.

*Some wording or layout quoted below was changed by 049 and 050. Where they differ, 049 and 050 hold.*

**Context.** A stranger may arrive knowing nothing: not what a delivery pass is, and not that DropNod sends no riders. The page must make sense without JavaScript (BUILD_PLAN T6.1).

**Decisions.**
- **Say who it is for, and what it is not.** The heading names the problem, and the line under it says DropNod is not a courier.
- **The pass is marked "Example"**, so it is not mistaken for a real delivery.
- **The server draws the whole page**, with the sample name Tunde. The name box appears once scripts run, in space kept for it, so nothing moves. With scripting off, the space is removed.
- **The box is not in a form.** The CSP has `form-action 'none'`, and Enter must never put a name in the address.
- **The typed name goes to `/new` in `sessionStorage`**, never in the address, where it could be logged or shared. It is removed when a pass is created, and goes with the tab.
- **No barrier.** Above the button its 112px pushed the button off a 360×640 screen, and below it, it held the steps far from the button. Removed after seeing it built.
- **No announcement on each keystroke.** The name is already read as it is typed.
- **A long name is cut short on the example pass** only when its line is full, so typing never moves the button. The strip reads "Waiting for {name}’s yes": "to say yes" left too little room, and cut "Oluwasegun".

**Consequences.** `/new` itself still needs JavaScript, so without it "Make a delivery pass" opens a form that cannot be sent. The wording is a first draft.

### 047. Leaving the opt-in list: withdraw only, by the vendor link
**Status:** Accepted (T6.2). **Where:** `worker/routes/card.ts`, `worker/db/cards.ts`, `lib/client/contact.ts`.

**Context.** The contract allowed `PUT` or `DELETE /api/card/contact`. The build plan asks only for withdrawal, and phone numbers are never verified.

**Decisions.**
- **Only `DELETE` is built.** Joining the list happens through the unticked box when a pass is made. A `PUT` would add a second way to put a stranger's number on it.
- **No `version` and no body.** It changes the list, not the pass, so it cannot conflict with an edit.
- **Any status.** A finished pass can still be used to leave.

**Known limit.** Someone can make a pass with another vendor's number, see that it is on the list and remove it. The list is only for DropNod's own messages, so the harm is small and there is no verification.

### 048. The privacy notice, where it is linked, and the cleanup job
**Status:** Accepted (T6.2). **Where:** `app/privacy/page.tsx`, `components/ContactOptOut.tsx`, `app/v/VendorScreen.tsx`, `worker/index.ts`.

*Some wording or layout quoted below was changed by 049 and 050. Where they differ, 049 and 050 hold.*

**Context.** The notice says passes are deleted, so something has to delete them. It was also needed where people type their details.

**Decisions.**
- **The cleanup moved here from T7.2,** so the notice is true on the day it goes live. It runs hourly and logs only how many passes it removed.
- **The notice is a static page in plain words.** Its deletion times come from `shared/windows.ts`, so they cannot drift from the rules.
- **Linked from three places:** the foot of `/`, above "Create pass" on `/new`, and the customer's directions form. The two forms open it in a new tab so nothing typed is lost.
- **"Stop contacting me" sits under the vendor's pass, not inside it,** because it is about the vendor's number, not this delivery. It shows only when the number is on the list.
- **The notice names the controller as "DropNod"** and gives an email address.

**Known limit.** The wording has not been checked by a lawyer. The Nigeria Data Protection Act 2023 asks a notice to identify the controller, and "DropNod" may need to become a person's or a registered business name.

### 049. Settled wording, and one fact once on every screen
**Status:** Accepted (screen-by-screen review after T6.2). **Where:** DESIGN.md §3, §5 and §7, the components named there, `worker/db/cards.ts` (`CONSENT_VERSION`).

*Partly replaced by 052 (the customer’s message to the seller, and the rider’s reason line).*

**This is settled.** Joshua approved it after a review of every screen and state. Do not reword or re-add any of it while building later slices. To change it, ask him, then add a record that supersedes this one. It overrides older wording quoted in earlier records.

**Words.** Use the first column on screen.

| Say | Not | Why |
|---|---|---|
| seller | vendor | People who sell say "seller". Code, API, database and docs still say `vendor` |
| Do not go | Do not leave | "Do not leave" reads as "stay where you are", also after arriving |
| Confirmed (seller's verdict) | Expected | Expected by whom, and what? |
| Delivery confirmed (customer's heading) | You are confirmed | A delivery is confirmed, not a person |
| parcel, in "Your parcel was set for …" and "Your parcel has arrived." | the item's name there | Item text can be anything, and "Your Sneakers has arrived" is wrong |
| Finish without the PIN | Close this pass | "Close" reads as closing the page |
| Delete this pass | Remove this pass | It is for good, and matches the "Delete pass" button |
| Couldn’t check | Not checked | "Not checked" reads as the customer not having checked |
| Not saved yet. Don’t leave until it is. | Not yet recorded. Stay here until it is. | Says what to do in plain words (here "leave" means leave the customer, which is right) |
| {Tunde} has not opened the link. | Not opened yet. | Says who and what |
| Location is off. | No problem. | Say what happened |
| Send the links again | Send again | Says what is sent |
| withdraw consent you gave | take back a yes you gave | It did not read as plain English |

**The landing page lines** are in DESIGN.md §5. The headline says "your customer is in", not "they’re in"; each of the three steps names who does what for whom.

**One fact once.**
- The seller's pass writes both numbers out above, so the send buttons there carry no "Opens WhatsApp with …’s number" line. The line stays on the screen after creating a pass, and whenever a button opens WhatsApp's contact picker.
- On the seller's pass, "Send to customer" is solid only while the customer has not answered.
- A rider whose time has passed reads "Call first" and the time. No "Call Tunde before you leave." under it, because the heading and the Call button already say so. Without a customer number, "Ask {seller} before you leave." stays.
- The empty logbook says "Nothing going out today." and leaves "Create a pass" to the button.
- The opt-out is one line and an underlined button under the pass, with no box or heading.
- One exception the other way: a locked PIN's line does not give the time, so a locked pass whose time has passed shows the time in its header.

**The opt-in tick** reads "DropNod may message me on WhatsApp about new features." The sentence "My number is saved for this only if I tick this box." said what an unticked box already means. `CONSENT_VERSION` is now `v2`; rows stored as `v1` keep that value. Change the version with any change to the sentence.

**Privacy links inside a form** sit in the line of text, with padding for a finger, not on a separate tall row.

**Reconsider if** real sellers, customers or riders misread a line.

### 050. Large text, the landing headline, and a form that is sending
**Status:** Accepted (the same review). **Where:** `components/Button.tsx`, `ContactBlock.tsx`, `app/page.tsx`, `app/new/NewPass.tsx`.

**Decisions.**
- **A button's icon never shrinks** (`[&>svg]:shrink-0`), so wrapping text cannot squash it.
- **A phone number stays on one line and shrinks on a narrow screen** (`min(1.25rem, 8.5vw)`), so it does not touch the pass edge at 200% text.
- **The landing headline is 40px on every width** (30px under 700px high). At 64px on a desktop the longer line broke into five.
- **A form that is sending is not re-checked.** Switching its boxes off blurs the focused one, and switched-off boxes read as empty, so every box turned red after a failed send. `/new` ignores blur while its `fieldset` is disabled (`tests/new-pass.test.tsx`). Any form that disables a `fieldset` and checks on blur must do the same.

**Not checked.** Large text was checked by raising the root size in a desktop browser, not with a phone's own setting.

### 051. The rider can call the seller, and the pass number is letters and digits
**Status:** Accepted (walkthrough after T6.2). **Where:** `worker/lib/serialize.ts`, `shared/card.ts`, `app/privacy/page.tsx`, BACKEND_CONTRACT §3, DATA_MODEL.

**Context.** A rider whose customer left no number, and had not replied, was told "Ask {seller} before you leave" with no way to do it. Separately, some passes were numbered like "-K2F", because the number was cut straight from a URL-safe id.

**Decisions.**
- **The rider's card carries `vendorPhone`.** The seller's name was already there, and the seller sends the rider the link from their own WhatsApp. This replaces the line in 035 that kept the number off the rider's card.
- **The privacy notice and the hint under the number on `/new` say so.**
- **The pass number is the first four letters or digits of the card id.** It is display only and never stored, so a few existing passes show a new number.

**Consequences.** Anyone holding a rider link can see the seller's number. A replaced rider link stops working, as before.

**Reconsider if** sellers do not want riders to have their number.

### 052. Say what happens next, and never leave someone with nowhere to go
**Status:** Accepted (walkthrough after T6.2). **Where:** `components/CustomerPass.tsx`, `RiderPass.tsx`, `SharePanel.tsx`, `Logbook.tsx`, `app/page.tsx`, DESIGN.md.

**Context.** Walking the app as the seller, the customer and the rider showed points where people would stop: the seller is not told of a yes, the customer does not know what Yes gives, the rider had nobody to call, and two seller screens had no way onward.

**Decisions.**
- **The customer is offered "Tell {seller} you said yes"** under the PIN, while the time has not passed. This replaces the quiet WhatsApp button in the seller's contact (032), which most people would not reach. It stays optional, and stays a `secondary` button.
- **Before Yes:** "Tap Yes to get your delivery PIN." **After:** "Open this link again to see your PIN."
- **"Next: tell the rider where to stop" looks like a button,** not an underlined line. It is 44px, smaller than a full button, so the PIN is not pushed down.
- **"No directions yet. Call {name} to ask." has its second sentence only under GO** (one fact once, 049).
- **Buttons have 16px side padding, fixed in px,** so large text does not squeeze a label to one word per line (050).
- **The rider always has the seller's contact** under the customer's, on open passes, and the reason lines say "Call {name}" for whoever has a number. This replaces the "Ask {seller}" line in 049.
- **"Your pass is ready" has "See this delivery".**
- **The delivery list keeps "Create a pass"** under its rows.
- **The landing page has more room on phones** (looser headline, wider gaps). From 768px it is unchanged.

- **That message says "I can receive my {item} …",** not "I have confirmed my {item}", which did not say what was confirmed.
- **Messages put "on" before a date** ("on Tue 22 Dec"), and nothing before "today" or "tomorrow".

**Consequences.** DropNod still messages nobody. A seller only hears of a yes if the customer sends the message, or if the seller opens the pass.

**Reconsider if** customers find the message button confusing, or sellers still miss replies.

### 053. The growth prompt: when it shows, where it goes, what is counted

**Decision (T6.3, agreed before building).**
- The prompt is on the customer's pass only, at the bottom, and only once the customer has answered or the delivery has ended. It never sits beside "Yes, I can receive it".
- It opens `/new` in a new tab, so the customer's pass and PIN stay open.
- A tap is counted by `POST /api/events/growth`: no token, no body, `204`. A failed count is silent on purpose, because the link must still open and there is nothing the customer could do. This is the one exception to "never fail silently".
- The privacy page names these taps in its list of counts.

**Limits.** Anyone can call the address, so the total is rough; rate limiting (058) only slows repeat calls. It counts taps, not people.

### 054. Link previews: fixed words, written for whoever receives them

**Decision (T6.3; wording revised after seeing it on WhatsApp).**
- Every preview text is fixed and holds nothing about a delivery. The seller's WhatsApp message above a card link already names the seller and the item.
- Each role's link says what it is for: the customer is asked to confirm, the rider is told it is a drop-off, the seller is told to keep it private (table in DESIGN).
- Two pictures, each a barrier and two words or fewer: card links say "Delivery pass"; public pages say "DropNod", so a stranger does not think a parcel is coming. The home page headline is the title under its picture. (It was first drawn inside the picture, and looked cluttered on a phone.)
- A title never repeats its picture (the "one fact once" rule, 049).
- The pictures were drawn once from the app's fonts, colours and barrier proportions and saved as files, so the build needs no image tool.
- The live address is written once, `SITE_URL` in `lib/previews.ts`, so preview pictures have a full address. T6.4 reuses it.

**Was.** One picture, "Your delivery pass", the same text for all three roles. It said the title twice, asked for nothing, and read wrongly on the rider's link and the home page.

### 055. What search engines are told

**Decision (T6.4).**
- The sitemap lists only the public pages: `/`, `/new/`, `/privacy/`, and the guides when they exist (T6.5).
- Card pages are `noindex` in the page and in the response header. They get no canonical address.
- `robots.txt` blocks nothing. Blocking `/c/`, `/r/` or `/v/` would stop search engines reading their `noindex`, and could stop link previews for bots that obey the file.
- The home title is "DropNod | Free delivery pass for online sellers", so a search result says what it is.
- Structured data says only fixed, true things: a free web app. No ratings or counts, so no rich search result is expected.
- The home page also names the site (`WebSite` structured data: `DropNod`, with `dropnod.pages.dev` as the backup name). Added after launch, when Google showed "Cloudflare" above the results. Google chooses the name itself, so this asks and cannot force it.

**Telling them about the site (T7.5).**
- Google Search Console uses a **URL prefix** property for `https://dropnod.pages.dev/`. A domain property needs DNS records, which are not ours to set on `pages.dev`.
- Ownership is proved by a meta tag, set in `app/layout.tsx`. It is public, not a secret, and it stays: Google checks it again later. The HTML file method was not used, because Cloudflare Pages redirects `.html` addresses.
- Bing Webmaster Tools imports the property from Search Console, so it needs no tag of its own.
- A later domain needs a new property and a new tag, beside the change to `SITE_URL`.

### 056. The guides: very plain words, nothing invented

**Decision (T6.5).**
- Two pages: what to send your rider, and how to stop wasted trips. Their links come from `lib/guides.ts`, used by the home page and the sitemap. There is no `/guides` index page for two links.
- Many readers have had little schooling. Short words, short lines, numbered steps, an example where a word could be unclear.
- No invented stories, figures or rider company rules. Where a cost varies, the guide says to ask the rider.
- Each is useful without DropNod, and ends with one button to `/new`.
- The advice was checked against web sources on 2026-12-24 (delivery company blogs, one seller's 30-day test, a Nairaland thread), which added three points: a change of place, money on delivery, and how long the rider waits. No sellers or riders were interviewed; correct the guides when real ones disagree.

### 057. Network states on an open pass

**Decision (T7.1).**
- All three passes warn "This may be out of date" when a check fails or the phone goes offline.
- "You are offline" retries by itself when the connection returns.
- When the delivery time ends while the page is open, the screen shows it at once, with or without a connection, then asks the server.
- Buttons are **not** disabled offline. Phones often misreport their connection, and a dead button explains nothing; a tap already says what went wrong.

**Not covered.** Opening a link with no connection shows the browser's own page. That needs offline support, which v1 leaves out.

## Changes of mind

| What | Was | Became | Why |
|---|---|---|---|
| Link previews | one picture and one text, “Your delivery pass” | two pictures, a text for each role | Said twice and asked for nothing (054) |
| Commands | `npm`/`npx` | `yarn` only | Joshua's choice |
| Google Fonts | `next/font/google` | `next/font/local` (self-hosted) | Build needs no network; no request to Google |
| Icons | plain names (`House`) | `HouseIcon` etc. | Plain names are deprecated |
| Template | `cacheComponents` on | removed | Not valid for a static export |
| Copy | Pidgin considered | standard English | Joshua's choice |
| Form errors | shown on submit | live, per box, after leaving it | Joshua asked for validation as you type |
| Date box | the phone's own | our own `DateField` | Format and placement differed per phone |
| Tick box | the browser's own | `.tick` | Invisible on iPhone in dark mode |
| `FormEvent` | React `FormEvent` | `SubmitEvent` and `SyntheticEvent` | Deprecated type |
| Opt-in sentence | with "My number is saved for this only if I tick this box.", `v1` | one sentence, `v2` | An unticked box already says it (049) |
| Screen wording | "vendor", "Do not leave", "Expected", "Close this pass" and more | the glossary in 049 | Review of every screen for vague lines |
| Landing headline size | 64px from 1024px | 40px | Five lines on a desktop (050) |
| Seller’s number on the rider’s card | never sent | sent | The rider had nobody to call (051) |
| Delivery list order | open passes together, earliest first | time passed below the ones still to come | Old rows hid today’s (045) |
| Customer’s message to the seller | a WhatsApp button in the seller’s contact | a button under the PIN | It was at the bottom of a long page (052) |
| New-time request | shown only with a requested time | also with a note alone | A note-only request showed nothing |
| Who can deliver with a PIN | awaiting and confirmed passes | confirmed passes only | The customer sees the PIN only after saying yes, so on an awaiting pass it could only be guessed (036) |
| Customer pass order | When, From, Rider, PIN | PIN under the barrier, time in the header | The PIN was far down and facts repeated |
| PIN tries after a rider swap | kept (DATA_MODEL §3 did not reset them) | back to 0 | A new rider on a locked pass was locked at once, under the old rider's name (039) |
| Where "Change time" sits | Its own block after "Where the rider stops" | In the customer's block, after Call | A block with only a button looked lost, cost a block and a tear line, and "Change rider" already sits in the rider's block (042) |
| How long the "Saved, tell the customer" block stays | Until a form is opened or the page is left | Also until the pass is read from the server again | It stayed on screen after the vendor had sent the message and come back, and could show a state the customer had already answered (042) |
| Where the vendor's answer buttons are built | T4.4 (endpoints only in its Build text; UI_SLICES counted them in slice 4) | T4.4, built in two parts (the endpoints, then the screen), now 6h | No task in BUILD_PLAN built the buttons, and the slice 4 demo needs them (041, 042) |

## Open items

None. Reviewed 28 December 2026, after the build plan was finished.

**Known limits, accepted for v1** (not done; pick one up only when asked):
- A custom domain and an X handle (`dropnod.pages.dev` is live).
- Whether the privacy notice must name a person or business, and a lawyer's read of it (048).
- Node 26 compatibility, and the ESLint 10 peer warning.
- Social-button blocklists (Fanboy's Social) hide links that start `https://wa.me/?text=`, so with such a blocker "Send to customer" and "Send to rider" disappear when no number was given. "Show or copy the links" still works.
- The pass number is the first four characters of the card id (`serialize.ts`), so it can hold look-alike characters (0 and O, 1, l and I), although people are meant to read it out. A clearer alphabet needs no migration, but it changes the contract.

**Closed:**
- Every DATA_MODEL §7 case passed on the live site (060).
- `/new` without JavaScript now says it needs JavaScript (`app/new/page.tsx`).
- The deployed behaviour of the whole journey is covered by `yarn e2e` on the live site (060).
- The token check accepts a signature whose last character was changed to a neighbour (A to B), because that character carries only 4 meaningful bits. It needs a valid token to begin with, so it is harmless, and it stays.
- Checked on real phones by Joshua (28 December 2026): a customer link tapped in WhatsApp opens in the phone's default browser; "Call" works on iPhone and Android; a delivery with the PIN works; the rider and seller screens are fine on Android; on an iPhone the keyboard behaves as expected after a wrong PIN (037).

---

### 058. Rate limits: what is limited, by what, and what happens when the limiter fails
**Status:** Accepted (T7.2). **Where:** `worker/lib/rateLimit.ts`, `worker/lib/auth.ts`, `worker/routes/cards.ts`, `worker/routes/events.ts`, `worker/wrangler.jsonc`.

**Context.** Anyone can call the API. It was not known whether Cloudflare enforces its rate-limiting binding on the free plan.

**Decision.** Use the binding, three limits, each over 60 seconds:

| What | Limit | Counted by |
|---|---|---|
| Making a pass | 20 | IP address (`cf-connecting-ip`) |
| Changing a pass, PIN tries included | 20 | pass and role |
| "Make your own delivery pass" tap counter | 10 | IP address |

- **The change limit lives in `requireRole`** and covers every method except `GET`, so a new action is limited without anyone remembering to add it. It runs after the token check, so bad links and the wrong role use up nothing.
- **Pass and role, not pass alone,** so a customer tapping again and again cannot stop the rider or the seller.
- **Opening a pass is not limited.** Pages reload it often, and it changes nothing.
- **If the limiter is missing or fails, the request goes through.** A fault in an extra protection must not stop a delivery.
- **Generous numbers,** because many phones on one mobile network share an IP address.
- **The address is handed to the limiter only.** It is never stored or logged, and the privacy page says so.

**Tested on the live site (25 December 2026).** 150 calls to the tap counter over one connection: 12 accepted, 138 refused. An earlier run of 40 calls, each on a new connection, was never refused. So a caller whose address changes, or who reaches different Cloudflare machines, can get past the limit.

**Consequences.** This slows a simple script. It does not stop a determined one. The exact limit on PIN guessing is still the 5-try lock in D1. If abuse appears, add Turnstile to pass creation. Cloudflare advises against IP keys because people share them; here there is no account to key on.

**Rejected.** Counting calls in D1: it costs a database write on every request from the free daily allowance, and means storing something made from IP addresses.

---

### 059. Keeping first-load JavaScript small
**Status:** Accepted (T7.3). **Where:** `scripts/size.mjs`, `shared/schemas.ts`, `lib/client/loadSchemas.ts`, `components/icons/`, `scripts/icons.mjs`, `tests/imports.test.ts`.

**Context.** The budget was under 150 KB of first-load JavaScript, compressed. The seller, customer, rider and new-pass pages were over it. Next.js and React alone are most of the budget.

**Decision.**
- **`zod/mini`, not `zod`.** Same rules, same messages and the same fields for every input. One difference: where no message was written, the reply says "Invalid input" instead of zod's longer sentence. Only a hand-made request can reach those.
- **The app's own copies of the icons,** with only the styles it draws. `scripts/icons.mjs` writes them from Phosphor, and a test checks each one draws exactly what Phosphor draws.
- **On the seller's pass, the input rules load after the pass is shown,** because only saving needs them. It is the same download, later. If it fails, nothing is sent and the screen says the network is poor.

**Measured on the live site (25 December 2026), after these changes.** Home 141 KB, new pass 169, seller 165, customer 172, rider 166. Cloudflare sends Brotli at about level 4. On a simulated slow 4G phone the pass pages showed their content in 2.6 seconds, inside the 3-second budget, which is unchanged.

**The budget changed** to 180 KB for making a pass and the three pass pages, and stays 150 KB for every other page. The home page, with very little of the app's own code, is already about 141 KB, mostly Next.js and React, so 150 on a pass page would mean cutting most of the app or dropping the framework. `yarn size` (`scripts/size.mjs`) fails when a page is over.

**Rejected.** Keeping 150 everywhere (a check that always fails is ignored), and deferring more code (the same download later, with more ways to fail on a poor network).
---

### 060. Release checks
**Status:** Accepted (T7.4). **Where:** `scripts/security-check.mjs`, `e2e/flow.spec.ts`, `playwright.config.ts`, `scripts/e2e.mjs`.

**Context.** The tests run against a copy of the database on one computer. Before release, the same rules have to hold on the deployed site, with the real secret, the real database and the real Pages to Worker connection.

**Decision.**
- **The security cases are a script that talks to the site over HTTP,** like any stranger could. It can be run again after every change that touches links, roles or the PIN.
- **It makes its own passes with made-up details and deletes them.** It never touches anyone else's pass. The one exception to deleting is a pass it expires on purpose, for the hourly cleanup.
- **It expires that pass with wrangler,** because no request can change a pass's lifetime, and no such request should exist.
- **Logs are checked by eye** in `wrangler tail`. The script sends recognisable values and lists what must not appear.
- **Extra fields are ignored, not refused.** Case 10 passes when `"status":"DELIVERED"` changes nothing: each request reads only the fields it knows.
- **One browser journey, not many.** Screen states are already covered by the component tests. It uses the installed Chrome, so there is no browser to download, and checks accessibility on each screen it passes.

**Consequences.** A run on the live site adds to the live counts. It creates seven passes, within the limit of 20 a minute; running it twice in a minute makes it wait.

**Run on the live site (27 December 2026).** Cases 1 to 13 passed in the script, the browser journey passed, the logs showed none of the test values, `TOKEN_SECRET` is set and no migration is waiting.

**Rejected.** A test-only address on the Worker to expire or reset passes (a way in that would ship to production), and many browser tests (slow, and they break with every change of wording).
