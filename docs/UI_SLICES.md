# UI_SLICES.md: DropNod

Each slice is UI plus the backend it needs, usable end to end. The core flow comes first because it carries the risk. The landing page is what many visitors see first, but it only needs to be ready before you publish. Estimates are rough, for focused hours.

- [x] **0. The gate stands** (5h) **RISKY**
  - Covers: Next.js static export, Worker, D1, tokens, fonts, Phosphor, `Barrier`, 404, deploy to `pages.dev`
  - Done when: the 404 page is live; the CSP has no console errors; storage and GPS have been tried from inside WhatsApp on your phone

- [x] **1. Create a pass** (8h) **RISKY: signed links**
  - Covers: `/new` (empty, errors, sending, share panel, storage blocked), `POST /api/cards`
  - Done when: three working links are produced; a retry makes no duplicate; WhatsApp opens with the right message

- [x] **2. Customer confirms** (9h) **RISKY: GPS inside WhatsApp**
  - Covers: `/c/#` (loading, unavailable, one-tap confirm, details, GPS denied or weak, PIN, barrier lift, vendor message button), `GET /api/card`, `seen`, `confirm`
  - Done when: confirming survives a reload; a customer link cannot do vendor actions; no GPS still works

- [x] **3. Rider delivers** (8h) **RISKY: PIN and field filtering**
  - Covers: `/r/#` (all verdicts, gate code, map, call, PIN entry, wrong, locked, not recorded), `deliver`
  - Done when: the correct PIN delivers; the sixth try is locked; the response has no PIN or vendor number

- [ ] **4. Vendor controls** (9h)
  - Covers: `/v/#` (status, opened, rider add or swap, approve, decline, change window, cancel, delete, no-PIN delivery), customer new-time form
  - Done when: the old rider link dies after a swap; a stale screen cannot overwrite a newer change

- [ ] **5. Gate logbook** (3h)
  - Covers: `/v/` (empty, partial, unavailable cleanup, storage blocked)
  - Done when: ten passes load, reschedules first

- [ ] **6. Front gate** (7h)
  - Covers: `/` with the printing pass, `/privacy`, growth prompt, opt-in and withdrawal, link preview, favicon, page metadata, sitemap, robots, two guide pages
  - Done when: the page makes sense without JavaScript; previews show no personal details

- [ ] **7. Night shift** (7h)
  - Covers: offline, slow, conflict, rate limits, cron purge, daily counts, dark mode, reduced motion, accessibility pass
  - Done when: every security test in DATA_MODEL passes; one Playwright run covers create, confirm, deliver

**Total: about 74 hours (see BUILD_PLAN.md).** If short of time, cut in this order: printing animation, weak-GPS message, dark mode.
