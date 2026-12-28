# DATA_MODEL.md: DropNod

*Database: Cloudflare D1 (SQLite). Drafted 9 December 2026.*

## 1. Entities

| Table | Holds | Lifetime |
|---|---|---|
| `cards` | One delivery: buyer, window, rider, location, PIN, status | Until 72 hours after the window ends |
| `vendor_leads` | Vendors who opted in to be contacted | Until they withdraw |
| `daily_counts` | Anonymous totals per day | Indefinite |

```mermaid
erDiagram
  cards {
    TEXT id PK
    TEXT request_id UK
    TEXT status
    INTEGER expires_at
  }
  vendor_leads {
    TEXT phone PK
    INTEGER consented_at
  }
  daily_counts {
    TEXT day PK
    TEXT metric PK
    INTEGER count
  }
```

**There are deliberately no relationships.** A foreign key from leads to cards would tie contact consent to data that must be deleted. Buyers and riders are not entities; they are fields on a card. Link tokens are not stored (see ARCHITECTURE.md).

## 2. Schema

All times are Unix seconds in UTC. The UI shows Africa/Lagos time. Phone numbers are stored as `234XXXXXXXXXX`. `normalizePhone` in `shared/phone.ts` accepts Nigerian mobile numbers only (`234` then 7, 8 or 9, then 0 or 1, then eight digits), typed as `0803 123 4567`, `+234 803 123 4567`, `+2340803...` or without the leading 0. Landlines and other countries are rejected.

```sql
-- migrations/0001_cards.sql
CREATE TABLE cards (
  id               TEXT PRIMARY KEY,
  request_id       TEXT NOT NULL UNIQUE,
  buyer_name       TEXT NOT NULL CHECK (length(buyer_name) BETWEEN 1 AND 60),
  buyer_phone      TEXT CHECK (length(buyer_phone) = 13 AND buyer_phone NOT GLOB '*[^0-9]*'),
  item             TEXT NOT NULL CHECK (length(item) BETWEEN 1 AND 100),
  vendor_phone     TEXT NOT NULL CHECK (length(vendor_phone) = 13 AND vendor_phone NOT GLOB '*[^0-9]*'),
  vendor_name      TEXT NOT NULL CHECK (length(vendor_name) BETWEEN 1 AND 60),
  window_start     INTEGER NOT NULL,
  window_end       INTEGER NOT NULL,
  status           TEXT NOT NULL DEFAULT 'AWAITING_BUYER'
                   CHECK (status IN ('AWAITING_BUYER','CONFIRMED','RESCHEDULE_REQUESTED','DELIVERED','CANCELLED')),
  rider_name       TEXT CHECK (length(rider_name) <= 60),
  rider_phone      TEXT CHECK (length(rider_phone) = 13 AND rider_phone NOT GLOB '*[^0-9]*'),
  rider_version    INTEGER NOT NULL DEFAULT 1,
  landmark         TEXT CHECK (length(landmark) <= 200),
  gate_code        TEXT CHECK (length(gate_code) <= 40),
  instruction      TEXT CHECK (length(instruction) <= 200),
  lat              REAL CHECK (lat BETWEEN -90 AND 90),
  lng              REAL CHECK (lng BETWEEN -180 AND 180),
  reschedule_start INTEGER,
  reschedule_note  TEXT CHECK (length(reschedule_note) <= 200),
  delivery_pin     TEXT NOT NULL CHECK (delivery_pin GLOB '[0-9][0-9][0-9][0-9]'),
  pin_attempts     INTEGER NOT NULL DEFAULT 0 CHECK (pin_attempts BETWEEN 0 AND 5),
  delivered_at     INTEGER,
  delivered_via    TEXT CHECK (delivered_via IN ('PIN','NO_PIN')),
  no_pin_reason    TEXT CHECK (length(no_pin_reason) <= 200),
  buyer_seen_at    INTEGER,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at       INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at       INTEGER NOT NULL,
  CHECK (window_end - window_start = 7200),
  CHECK ((lat IS NULL) = (lng IS NULL)),
  CHECK ((status = 'DELIVERED') = (delivered_at IS NOT NULL)),
  CHECK ((status = 'DELIVERED') = (delivered_via IS NOT NULL)),
  CHECK (delivered_via IS NOT 'NO_PIN' OR no_pin_reason IS NOT NULL)
);
CREATE INDEX idx_cards_expires ON cards (expires_at);
```

```sql
-- migrations/0002_leads_counts.sql
CREATE TABLE vendor_leads (
  phone           TEXT PRIMARY KEY CHECK (length(phone) = 13 AND phone NOT GLOB '*[^0-9]*'),
  consented_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  consent_version TEXT NOT NULL
);

CREATE TABLE daily_counts (
  day    TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN
         ('card_created','buyer_opened','buyer_responded','delivered','growth_click')),
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric)
);
```

**Non-obvious choices**
- Rider fields are nullable because a rider may be assigned later.
- `buyer_phone` is optional. With it, "Send to buyer" opens that chat and the rider can call; without it, the vendor picks the chat and no call button shows. It is deleted with the card.
- There is no `window_end` for reschedules: windows are always 2 hours.
- `version` stops a stale screen from overwriting a newer change.
- `delivery_pin` is stored readable because the buyer must see it. It is short-lived.
- `daily_counts.day` is the Lagos calendar date (`YYYY-MM-DD`, UTC+1 all year). `card_created` goes up only when a new card is really made, never on a repeat. `buyer_opened`, `buyer_responded` and `delivered` are written by the Worker (`worker/db/counts.ts`, best effort, see BACKEND_CONTRACT); `growth_click` is written by `POST /api/events/growth`. `vendor_leads.consent_version` is `v2` (`v1` rows were ticked under the longer sentence, DECISIONS 049); change it whenever the opt-in wording changes.
- `request_id` makes retries safe on bad networks. It must come from `crypto.randomUUID()`, since replaying it returns the vendor link.
- `expires_at` is `window_end + 72h`, capped at `created_at + 21 days`. A new window can be at most 14 days ahead. A window change is refused when the cap would put `expires_at` at or before the new `window_end` (the pass would be deleted before its delivery); this can only happen to a pass made about a week or more earlier (T4.4).
- Phone numbers on leads are **unverified**. Anyone can type someone else's number, so confirm by message before marketing to it.

### Status rules

| From | Action | By | To |
|---|---|---|---|
| Awaiting, Confirmed | Confirm | Buyer | Confirmed |
| Awaiting, Confirmed | Request reschedule | Buyer | Reschedule requested |
| Reschedule requested | Approve the requested window | Vendor | Confirmed |
| Reschedule requested | Decline, or set another window | Vendor | Awaiting |
| Awaiting, Confirmed | Change window | Vendor | Awaiting |
| Confirmed | Enter correct PIN | Rider | Delivered |
| Any open status | Mark delivered without PIN (a reason is required) | Vendor | Delivered |
| Any open status | Cancel | Vendor | Cancelled |

Delivered and Cancelled are final. The table is code in `shared/status.ts` (`nextStatus`, `canAct`), and the Worker must use it rather than repeat the rules in SQL.

## 3. Access rules

D1 has no Row Level Security. **The Worker is the only way to the data**, so these rules are code.

| Table | Read | Insert | Update | Delete |
|---|---|---|---|---|
| `cards` | Holder of a valid link, filtered by role | Anyone, rate-limited | By role, per status rules | Vendor of that card; cron |
| `vendor_leads` | You, via the Cloudflare dashboard | Create request with consent ticked | Never (a second tick keeps the first) | Vendor of a card with that phone (`DELETE /api/card/contact`); you |
| `daily_counts` | You | Server only | Server only | You |

### Policy 1: authenticate the link

```ts
type Role = 'v' | 'c' | 'r';

// token = cardId.roleSegment.signature      roleSegment: 'v' | 'c' | 'r<riderVersion>' (for example 'r2')
// signature = base64url(HMAC-SHA256(TOKEN_SECRET, `v1|cardId|roleSegment`))
// Real code: worker/lib/tokens.ts (parseToken, verifyToken, authorize)
async function authorize(env: Env, token: string) {
  const verified = await verifyToken(env.TOKEN_SECRET, token); // shape + signature, no database
  if (!verified) return null;

  const card = await env.DB
    .prepare('SELECT * FROM cards WHERE id = ?1 AND expires_at > unixepoch()')
    .bind(verified.cardId)
    .first<CardRow>();
  if (!card) return null;

  // A swapped rider has a higher rider_version, so the old link stops here.
  if (verified.role === 'r' && card.rider_version !== verified.riderVersion) return null;
  return { card, role: verified.role };
}
```

The signature is checked with `crypto.subtle.verify`, never `===`. `newCardId()` makes 128 random bits (22 URL-safe characters). Because the rider version is in the signed token, a forged or edited token is rejected before any database read. Every failure returns the same `null`, so a caller cannot tell a forged token from an expired card.

### Policy 2: return only listed fields

Never return the row. Build each response by naming fields.

| Field | Vendor | Buyer | Rider |
|---|---|---|---|
| Buyer name, item, window, status | Yes | Yes | Yes |
| Rider name and phone | Yes | Yes | Yes |
| Business name | Yes | Yes | Yes |
| Vendor phone | Yes | Yes | Yes |
| Landmark, gate code, instruction, pin | Yes | Yes | Yes |
| Reschedule request | Yes | Yes | Status only |
| Delivery PIN | No | **Yes** | **Never** |
| Buyer phone (optional) | Yes | No | Yes, current rider only |
| Buyer and rider links | Yes | No | No |

### Policy 3: update only allowed columns, atomically

Each action has its own strict Zod schema and its own SQL. No generic "update card" endpoint.

```sql
-- Buyer confirms
UPDATE cards
SET status='CONFIRMED', landmark=COALESCE(?3,landmark), gate_code=COALESCE(?4,gate_code),
    instruction=COALESCE(?5,instruction), lat=COALESCE(?6,lat), lng=COALESCE(?7,lng),
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND version=?2 AND status IN ('AWAITING_BUYER','CONFIRMED')
  AND window_end > ?8;   -- built in T2.3 (worker/db/cards.ts); the link check already refuses expired cards

-- Buyer asks for a new time (built in T4.3: worker/db/cards.ts)
UPDATE cards
SET status='RESCHEDULE_REQUESTED', reschedule_start=?3, reschedule_note=?4,
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND version=?2 AND status IN ('AWAITING_BUYER','CONFIRMED');

-- Vendor adds or swaps the rider (built in T4.2: worker/db/cards.ts)
-- pin_attempts goes back to 0: the tries belong to the rider who made them, so a new rider starts with all five
UPDATE cards
SET rider_name=?3, rider_phone=?4, rider_version=rider_version+1, pin_attempts=0,
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND version=?2 AND status NOT IN ('DELIVERED','CANCELLED');

-- Vendor approves the requested time (built in T4.4: worker/db/cards.ts)
-- ?1 is the saved reschedule_start; the Worker works out ?2 (window_end) and ?3 (expires_at) with shared/windows.ts
UPDATE cards
SET status='CONFIRMED', window_start=?1, window_end=?2, expires_at=?3,
    reschedule_start=NULL, reschedule_note=NULL, version=version+1, updated_at=unixepoch()
WHERE id=?4 AND version=?5 AND status='RESCHEDULE_REQUESTED' AND reschedule_start=?1;

-- Vendor declines the request (built in T4.4: worker/db/cards.ts): window and expiry stay
UPDATE cards
SET status='AWAITING_BUYER', reschedule_start=NULL, reschedule_note=NULL,
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND version=?2 AND status='RESCHEDULE_REQUESTED';

-- Vendor sets another window (built in T4.4: worker/db/cards.ts); also how a request is answered with a different time
UPDATE cards
SET status='AWAITING_BUYER', window_start=?1, window_end=?2, expires_at=?3,
    reschedule_start=NULL, reschedule_note=NULL, version=version+1, updated_at=unixepoch()
WHERE id=?4 AND version=?5 AND status IN ('AWAITING_BUYER','CONFIRMED','RESCHEDULE_REQUESTED');

-- Vendor cancels (built in T4.5: worker/db/cards.ts); the request, if any, is cleared
UPDATE cards
SET status='CANCELLED', reschedule_start=NULL, reschedule_note=NULL,
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND version=?2 AND status IN ('AWAITING_BUYER','CONFIRMED','RESCHEDULE_REQUESTED');

-- Vendor closes without the PIN (built in T4.5: worker/db/cards.ts); the reason is required (see the CHECKs above)
UPDATE cards
SET status='DELIVERED', delivered_at=unixepoch(), delivered_via='NO_PIN', no_pin_reason=?1,
    reschedule_start=NULL, reschedule_note=NULL, version=version+1, updated_at=unixepoch()
WHERE id=?2 AND version=?3 AND status IN ('AWAITING_BUYER','CONFIRMED','RESCHEDULE_REQUESTED');

-- Vendor deletes the pass, any status (built in T4.5: worker/db/cards.ts); all three links stop working
DELETE FROM cards WHERE id=?1 AND version=?2;

-- Rider PIN, step 1: spend an attempt before comparing (built in T3.2: worker/db/cards.ts)
UPDATE cards SET pin_attempts = pin_attempts + 1
WHERE id=?1 AND rider_version=?2 AND pin_attempts < 5
  AND status = 'CONFIRMED' AND expires_at > ?4
RETURNING delivery_pin, pin_attempts;   -- the tries used, so a wrong guess can say how many are left

-- Step 2: only if the PIN matched
UPDATE cards
SET status='DELIVERED', delivered_at=unixepoch(), delivered_via='PIN',
    version=version+1, updated_at=unixepoch()
WHERE id=?1 AND rider_version=?2 AND status = 'CONFIRMED';
```

If a statement changes no rows, return a conflict and reload. Never report success.

### How each rule could be bypassed

| Mistake | Result | Prevention |
|---|---|---|
| Role trusted without verifying the signature | Buyer becomes vendor | Role is inside the signed string |
| Rider version left out of the signature | Old rider keeps access | Signed and re-checked in the update |
| `return c.json(card)` | PIN and phones leak | One serializer per role, with tests |
| Request body spread into SQL | Buyer sets `DELIVERED` | Strict schemas, fixed column lists |
| Read attempts, then increment | Parallel guesses beat the limit | Single `UPDATE ... RETURNING` |
| String-built SQL | Injection | `.bind()` only |
| Injected script on a page | Steals saved vendor links | No raw HTML, strict CSP, no third-party scripts |

**Rate limits (DECISIONS 058):** the Workers rate-limiting binding, over 60 seconds: making a pass 20 per IP address; any change to a pass, PIN tries included, 20 per pass and role; the tap counter 10 per IP address. Opening a pass is not limited. It is approximate and per location, so it only slows abuse, and if it fails the request goes through. The 5-attempt PIN lock in D1 is the exact limit. Nothing about the caller is stored.

## 4. Indexes and performance

| Query | Frequency | Index |
|---|---|---|
| Card by ID | Every request | Primary key |
| Duplicate create check | Each create | `request_id` unique |
| Purge expired | Cron | `idx_cards_expires` |
| Lead by phone | Rare | Primary key |

- The vendor's "Today" list makes one request per saved card, which is fine for 10.
- Each insert or delete also writes index rows, so one card costs several of the 100,000 daily row writes.
- Nothing grows without limit except `daily_counts`, at 5 rows a day.

## 5. Data lifecycle

- **Cron, hourly:** `DELETE FROM cards WHERE expires_at <= unixepoch();`
- **Between expiry and the next run:** expired cards are already rejected by `authorize`.
- **Vendor deletes a card early:** `DELETE FROM cards WHERE id=?1 AND version=?2;` (T4.5, any status). All three links stop working.
- **Cancelled or delivered cards:** same expiry as others.
- **Lead withdrawal:** `DELETE /api/card/contact` deletes the row; "Stop contacting me" on the vendor page calls it. The privacy notice gives a contact for later requests.
- **No orphans:** there are no child rows or files.
- **Device data:** deleting a pass removes it from `localStorage` (T5.1). The logbook removes a saved pass when the server answers `GONE` for it, such as after expiry, and in no other failure (T5.2, DECISIONS 045).
- **A name tried on the landing page** stays on the device, in `sessionStorage`, until a pass is created or the tab is closed. It is never sent by itself (DECISIONS 046).
- **History:** deleted rows can be restored with D1 Time Travel for 7 days on Free. If you ever restore, run the purge immediately.

## 6. Migrations and seed data

**Setup you must do** (the database is `dropnod`)
1. `yarn wrangler login`, then `yarn wrangler d1 create dropnod` (T0.2).
2. Paste the printed id into the `DB` binding in `worker/wrangler.jsonc`.
3. `yarn db:migrate:local`, then `yarn db:migrate:remote`.
4. In T1.2: make a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Locally, put `TOKEN_SECRET=<it>` in `worker/.dev.vars` (Git ignores it). For production use a *different* secret: `yarn wrangler secret put TOKEN_SECRET -c worker/wrangler.jsonc`. Never paste a secret into chat, a commit or a doc.
5. The cron trigger `0 * * * *` is in `worker/wrangler.jsonc` (T6.2); `yarn deploy:api` registers it.

**Seed (local only)**

```sql
-- seed.sql: fake numbers, times relative to now
INSERT INTO cards (id, request_id, buyer_name, item, vendor_phone, vendor_name,
  window_start, window_end, status, delivery_pin, expires_at)
VALUES
 ('seedAwaiting','req-1','Ada','Ankara set','2348000000001','Ada''s Closet',
  unixepoch()+3600, unixepoch()+10800,'AWAITING_BUYER','1234', unixepoch()+270000),
 ('seedConfirmed','req-2','Tunde','Sneakers','2348000000001','Ada''s Closet',
  unixepoch()+7200, unixepoch()+14400,'CONFIRMED','4821', unixepoch()+273600),
 ('seedReschedule','req-3','Chioma','Hair bundle','2348000000001','Ada''s Closet',
  unixepoch()+7200, unixepoch()+14400,'RESCHEDULE_REQUESTED','0907', unixepoch()+273600),
 ('seedExpired','req-4','Old','Test','2348000000001','Ada''s Closet',
  unixepoch()-300000, unixepoch()-292800,'AWAITING_BUYER','0000', unixepoch()-33600);

UPDATE cards SET buyer_phone='2348000000003', rider_name='Musa', rider_phone='2348000000002',
  landmark='Blue gate opposite the pharmacy', gate_code='B-2291'
WHERE id='seedConfirmed';
```

`yarn seed:links` (`scripts/seed-links.mjs`) signs and prints the three links for each seeded ID using the secret in `worker/.dev.vars`. Optional argument: the site URL.

## 7. Security test cases

Use two cards, A and B. Every "rejected" case must leave the database unchanged.

`yarn check:security <site address>` runs cases 1 to 13, counted from the top, against a running site. Case 14 (the cron) is checked with the command it prints, after the next full hour, and case 15 (logs) by watching `wrangler tail` while it runs. A box is ticked when the case is covered; T7.4 is done when all pass on the deployed site.

- [x] Change the card ID in A's token to B's: rejected.
- [x] Change `.c.` to `.v.` in a buyer token: rejected. *(covered by `tests/worker/card.test.ts` (T2.1 read) and `tokens.test.ts`)*
- [x] Call a vendor action with a buyer token, and a buyer action with a rider token: rejected. *(covered: `seen` (T2.1) and `confirm` (T2.3) with rider and vendor tokens are rejected; `deliver` (T3.2) with customer and vendor tokens is rejected; `PUT /rider` (T4.2) with customer and rider tokens is rejected; `reschedule` (T4.3) with vendor and rider tokens is rejected; `reschedule/approve`, `reschedule/decline` and `PUT /window` (T4.4) with customer and rider tokens are rejected; `cancel`, `delivered-no-pin` and `DELETE /api/card` (T4.5) with customer and rider tokens are rejected; the opt-in withdrawal (`DELETE /api/card/contact`) with customer and rider tokens is rejected (T6.2))*
- [x] Rider response JSON contains no `delivery_pin`. It does carry the vendor phone (DECISIONS 051). *(covered (T2.1))*
- [x] Buyer response contains no buyer or vendor link, and no `buyer_phone`. *(covered (T2.1))*
- [x] A card without a buyer phone saves, and the rider page shows no call button. *(passed on the live site, 27 December 2026)*
- [x] After a rider swap, the old rider link cannot read or deliver. *(reading (T2.1), delivering (T3.2) and the swap itself (T4.2) are covered)*
- [x] Five wrong PINs, then the correct one: still locked. *(covered (T3.2))*
- [x] Send 20 wrong PINs in parallel: at most 5 are checked. *(covered (T3.2), in the tests and against a local Worker with 20 parallel requests)*
- [x] Add `"status":"DELIVERED"` to a buyer request: ignored, and the status does not change (060). *(passed on the live site, 27 December 2026)*
- [x] Save with an old `version`: conflict, nothing overwritten. *(covered: `confirm` (T2.3), `reschedule` (T4.3), `PUT /rider` (T4.2), the three T4.4 answers, and `cancel`, `delivered-no-pin` and `DELETE` (T4.5))*
- [x] Use a link for an expired or deleted card: "no longer available". *(passed on the live site, 27 December 2026)*
- [x] Open all three pages without acting: status unchanged. *(passed on the live site, 27 December 2026)*
- [x] Run the cron: expired cards go, others and leads stay. *(covered (T6.2): in the tests, and an expired card removed by a triggered run against a local Worker)*
- [x] Worker logs contain no tokens, phone numbers or gate codes. *(passed on the live site, 27 December 2026)* *(watched with `wrangler tail`: only the method, address and result of each request)*

**Note:** "buyer opened" is recorded by a separate `POST` that sets `buyer_seen_at` once, so reading a card never writes. It is counted once, by the call that really sets it.
