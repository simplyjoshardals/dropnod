# DropNod

A free delivery pass for online sellers in Nigeria: the customer confirms, the rider knows where to go, and a PIN proves the handover, with no sign-up and no app.

**Live:** https://dropnod.pages.dev

## The problem

Sellers who send orders by rider arrange each delivery across WhatsApp chats and calls. The customer is out, the rider guesses the address or waits at an estate gate, and nobody can show whether the parcel arrived.

DropNod puts one delivery on one pass, with a separate private link for each of the three people. It is not a courier: the seller uses their own rider.

## Features

**Seller**
- Make a pass in one form, then send the customer and rider their links on WhatsApp.
- See whether the customer opened it and answered.
- Approve or decline a new time, move the time, add or change the rider, cancel, delete, or mark delivered without the PIN (with a reason).
- Find the passes made on this device under "Your deliveries".

**Customer**
- Say yes with one tap, or ask for another time.
- Add a landmark, gate code, instruction and, if wanted, a one-time GPS location.
- Get a 4-digit PIN to give the rider on receiving the parcel.

**Rider**
- See at a glance whether to go.
- Get the landmark, gate code and map link, and call the seller (and the customer, if the seller added their number).
- Enter the customer's PIN to mark the delivery done.

**For everyone**
- Clear screens for slow, offline, out-of-date and server-down states. A delivery is never shown as recorded until the server says so.
- Light and dark themes that follow the phone.
- Personal details are deleted 72 hours after the delivery window ends.

## Tech stack

| Piece | Why |
|---|---|
| Next.js 16 (static export), React 19 | Pages are built ahead of time, so there is no server rendering to pay for or wait on |
| TypeScript | One set of types from the database to the screen |
| Tailwind CSS 4 | Design tokens in one place, little CSS shipped |
| Zod | The same rules check the form in the browser and the request on the server |
| Hono on a Cloudflare Worker | A small typed API, with scheduled cleanup and rate limits |
| Cloudflare D1 (SQLite) | Same platform as the API, with constraints enforced by the database |
| Cloudflare Pages | Serves the static site and forwards `/api` to the private Worker |
| Vitest, Testing Library | Tests for rules, API and screens |
| Playwright with axe | One full journey in a real browser, with accessibility checks |

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>seller, customer, rider"]
  subgraph CF[Cloudflare]
    P["Pages<br/>static site"]
    F["Pages Function<br/>/api/*"]
    W["Private Worker<br/>Hono API"]
    D[("D1 database")]
    C["Hourly cron"]
  end
  B -->|loads pages| P
  B -->|JSON with the link token| F
  F -->|service binding| W
  W --> D
  C -->|starts cleanup| W
  B -.->|WhatsApp and map links| X["WhatsApp, Google Maps"]
```

The site is static. Anything that reads or changes a delivery goes to one small Worker that has no public address of its own.

### The main flow

```mermaid
sequenceDiagram
  actor S as Seller
  participant A as API
  actor C as Customer
  actor R as Rider
  S->>A: Make a pass
  A-->>S: Three private links
  S->>C: Customer link (WhatsApp)
  S->>R: Rider link (WhatsApp)
  C->>A: Yes, I can receive it
  A-->>C: 4-digit PIN
  R->>A: Open the rider link
  A-->>R: Where to go, never the PIN
  C->>R: Tells the PIN at handover
  R->>A: Submit the PIN
  A-->>R: Delivered
```

## Key decisions and trade-offs

| Decision | What it buys | What it costs |
|---|---|---|
| Private links instead of accounts | Nobody signs up | Whoever holds a link has that role |
| The token sits after `#` in the address | It is not sent with page requests, so it stays out of page logs and link previews | Pages need JavaScript |
| Static site plus a small API | Stays inside free limits, fast to load | No server-rendered pass pages |
| A separate response shape for each role | A new database column is never sent by accident | A little repeated code |
| Refresh on return, no live connection | Simple and cheap on mobile data | A screen left open can be out of date until it is checked again |
| A version number on every pass | An old screen cannot overwrite a newer change | The user sometimes has to look again and retry |
| First-load JavaScript has a budget | Quicker on a slow phone: 180 KB for pass screens and the form, 150 KB elsewhere | Icons are copied into the repo and validation loads in two parts |

Each decision, with what was rejected, is recorded in [docs/DECISIONS.md](docs/DECISIONS.md).

## Security

Screens are not trusted. Every rule is enforced in the Worker.

- **Signed links.** `cardId.role.signature`, signed with HMAC-SHA256. A forged or edited link is rejected before the database is read, and no link is stored.
- **Least data.** The rider is never sent the PIN. The customer is never sent the seller's or rider's link.
- **PIN guessing.** Five tries. A try is spent in one database step before the PIN is compared, so guesses sent at the same moment cannot exceed five.
- **Rider changes.** The old rider link stops working.
- **Rate limits** on making passes and on changes.
- **Browser.** A strict Content Security Policy, `no-referrer`, `no-store` on API responses, `noindex` on pass pages, no analytics scripts.
- **Privacy.** Expired passes are deleted every hour. Only anonymous daily totals are kept, plus the phone numbers of sellers who ticked the box to be contacted.

`yarn check:security <site address>` runs the security cases in [docs/DATA_MODEL.md](docs/DATA_MODEL.md) against a running site.

**What this does not protect against:** a forwarded customer link exposes the PIN, and a seller can open the customer link, so the PIN is not proof against the seller. It shows that the rider got the code, not that the right parcel was handed over.

## Design: Gate Pass

Every delivery is a visitor's pass. A barrier shows the state, one big word says what to do, and the pass holds the details. It works for gated estates and open streets alike.

- Three status colours (go, wait, stop), always with words beside them.
- Big Shoulders for verdicts, times and codes; Atkinson Hyperlegible for reading.
- Flat, with borders and tear lines; no gradients or shadows.
- Designed for a 360px phone first, with large text and one-thumb use in mind.

The tokens and patterns are in [docs/DESIGN.md](docs/DESIGN.md).

## Run it on your computer

You need Node 22.19 or newer. Yarn 4 comes through Corepack.

```bash
corepack enable
yarn install
```

Make a file named `worker/.dev.vars` with one line:

| Variable | Where | What it is |
|---|---|---|
| `TOKEN_SECRET` | `worker/.dev.vars` on your computer; a Worker secret when deployed | Signs the links. At least 32 characters. Never commit it |

This prints a random value to use:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Then:

```bash
yarn db:migrate:local   # once, and after new migrations
yarn dev:api            # terminal 1: API on port 8787
yarn dev                # terminal 2: site on http://localhost:3000
```

There is no seed data: make a pass at http://localhost:3000/new/ and open its three links.
To see other states, `yarn try:status <STATUS>` changes your newest local pass to `AWAITING_BUYER`, `CONFIRMED`, `RESCHEDULE_REQUESTED`, `DELIVERED` or `CANCELLED`.

## Tests

```bash
yarn test         # rules, API and screens
yarn typecheck
yarn lint
yarn build        # static site in out/
yarn size         # first-load JavaScript against the budget, after a build
yarn e2e          # the whole journey in your installed Chrome; add --headed to watch
```

Against the live site:

```bash
yarn e2e https://dropnod.pages.dev
yarn check:security https://dropnod.pages.dev
```

`yarn check:security` makes its own test passes and deletes them. It leaves one expired on purpose, for the hourly cleanup, and changes that one row with wrangler, so wrangler must be signed in. Run `yarn wrangler tail -c worker/wrangler.jsonc` in a second window at the same time and check that the words it lists at the end never appear there. Both live runs add to the daily counts.

## Deploy

For your own copy, first create a D1 database (`yarn wrangler d1 create dropnod`), put its id in `worker/wrangler.jsonc`, set `SITE_URL` in `lib/previews.ts`, and set the secret:

```bash
yarn wrangler secret put TOKEN_SECRET -c worker/wrangler.jsonc
```

Then:

```bash
yarn db:migrate:remote
yarn deploy:api     # always first
yarn deploy:site
```

## Known limitations

- Anyone holding a link has that role.
- No way to change the signing secret without breaking every existing link.
- "Your deliveries" lives only in that browser. The private seller link is the real record.
- Nigerian mobile numbers only, and English only.
- No automatic messages: the seller sends each link on WhatsApp.
- Some social-button blockers hide the WhatsApp send buttons when no number was given; the links can still be copied.
- A deleted pass may be recoverable from the database's history for 7 more days.

## Possible next steps

Not built, and not promised: a custom domain, seller accounts, a saved rider list, offline viewing for riders, and photo proof of delivery.

## Project documents

[Requirements](docs/REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Design](docs/DESIGN.md) · [Decisions](docs/DECISIONS.md) · [Build plan](docs/BUILD_PLAN.md)
