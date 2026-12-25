# BACKEND_CONTRACT.md: DropNod

*What the UI needs from the Worker.*

## 1. Changes applied to the other docs

| Gap the design exposed | Change | Where |
|---|---|---|
| Customer could not tell who was sending | New required `vendor_name` | DATA_MODEL, REQUIREMENTS |
| Static Next.js pages use inline scripts, which a strict CSP blocks | Add script hashes at build time, as a header in `_headers` | ARCHITECTURE |
| Local development with a static export | Rewrite `/api` only in development | ARCHITECTURE |
| Window changes affect expiry | Recompute `expires_at`, clear reschedule fields | This file |
| An old pass moved far ahead could be deleted before its window | Refuse a window the pass would not live to see (`TOO_OLD`) | This file, DATA_MODEL |
| `DELETE /api/card` had no answer shape, and there is no card left to return | `200 { "deleted": true }`; a retry is `GONE` | This file |
| A cancelled or no-PIN pass could still carry the customer's request for a new time | Cancel and no-PIN delivery clear both request fields, as the window changes do | This file, DATA_MODEL |

## 2. Requests

- Token sent as `Authorization: Pass <token>`. JSON only. No streaming or pagination.
- Every change sends `version`, except `create`, `seen`, `deliver` and `growth`.
- Every successful card call returns the fresh card.

| Method and path | Role | Body | Screen |
|---|---|---|---|
| `POST /api/cards` | none | `requestId, vendorName, vendorPhone, buyerName, buyerPhone?, item, windowStart, riderName?, riderPhone?, contactOptIn` | `/new` |
| `GET /api/card` | v, c, r | none | all cards, logbook |
| `DELETE /api/card` | v | `version` | `/v` |
| `POST /api/card/seen` | c | none | `/c` |
| `POST /api/card/confirm` | c | `version, landmark?, gateCode?, instruction?, lat?, lng?` | `/c` |
| `POST /api/card/reschedule` | c | `version, windowStart?, note?` (at least one) | `/c` |
| `PUT /api/card/rider` | v | `version, riderName, riderPhone` | `/v` |
| `PUT /api/card/window` | v | `version, windowStart` | `/v` |
| `POST /api/card/reschedule/approve` | v | `version` (needs a requested time) | `/v` |
| `POST /api/card/reschedule/decline` | v | `version` | `/v` |
| `POST /api/card/cancel` | v | `version` | `/v` |
| `POST /api/card/delivered-no-pin` | v | `version, reason` | `/v` |
| `DELETE /api/card/contact` | v | none | `/v` |
| `POST /api/card/deliver` | r | `pin` | `/r` |
| `POST /api/events/growth` | none | none | `/c` |

**Reading a card (`GET /api/card`).** The token comes in `Authorization: Pass <token>`, never in the address. Every kind of bad token (no header, wrong shape or scheme, forged, role changed, another card's signature, expired or deleted card, replaced rider link) gives the same `GONE` (404), so the answer teaches an attacker nothing. A genuine token used for something its role may not do gives `FORBIDDEN` (403). A missing or short `TOKEN_SECRET` gives 503. A read never writes. Each role gets its own response, written out field by field in `worker/lib/serialize.ts`:

| | Customer `c` | Rider `r` | Vendor `v` |
|---|---|---|---|
| Pass (`passNo, version, status, serverNow, vendorName, buyerName, item, windowStart, windowEnd, rider`) | yes | yes | yes |
| Place (`landmark, gateCode, instruction, lat, lng`) | yes | yes | yes |
| `deliveryPin` | **yes, only here** | never | never |
| `vendorPhone` | yes | yes | yes |
| `buyerPhone` | never | yes (null if not given) | yes |
| `reschedule` | yes | never | yes |
| `pinTriesLeft` | never | yes (5 minus wrong tries, not below 0) | never |
| `pinLocked`, `delivered`, `buyerSeenAt`, `contactOptIn`, `links` | never | never | yes |

No response contains a database column name, a token or a link, except the vendor's own `links`.

**Marking seen (`POST /api/card/seen`).** Customer token only (rider or vendor get `FORBIDDEN`). Sets `buyer_seen_at` the first time only (`WHERE buyer_seen_at IS NULL`), so opening the link again never moves it, and many opens at once leave one time. It does **not** change `version` or `updated_at`, so it can never cause a conflict for the vendor. It returns the customer card.

**Create (`POST /api/cards`)** returns the vendor card with status **201**. Sending the same `requestId` again returns **200** and the *original* card and links, whatever the new body says, so a retry on a bad network never makes a second pass. The body is limited to 4 KB. Fields the client must not control (`status`, `deliveryPin`, `id`, `version`, `riderVersion`, `expiresAt`) are ignored. A window that has ended or is over 14 days away gives `INVALID_INPUT` with `fields.windowStart`. The vendor card has no PIN: only the customer sees it. Saving the opt-in and the daily count happen after the card is saved, and a failure there never loses the card.

**Confirming (`POST /api/card/confirm`).** Customer token only (rider or vendor get `FORBIDDEN`). The body is `version` plus optional `landmark`, `gateCode`, `instruction`, and `lat` with `lng` (both or neither). An empty text box counts as not sent. The screen's one tap sends only `{ "version": n }`. Fields the customer must not control (`status`, `deliveryPin`, `id`, and so on) are ignored. The server decides in this order:

1. The status must allow a yes (`AWAITING_BUYER` or `CONFIRMED`, from `shared/status.ts`). Cancelled, delivered, or waiting on a new time gives `NOT_ALLOWED` (409).
2. Already `CONFIRMED` and no details sent: nothing to change, so it answers **200** with the current card, even from a stale page. A second tab or a retry is not an error and does not move `version`.
3. The window must not have ended (`window_end > now`), or `NOT_ALLOWED`. A yes for a time that is over would only mislead the rider.
4. One `UPDATE` does the work, and it only matches if the `version` is still the one the customer saw, the status is still open and the window is still ahead (`WHERE id = ? AND version = ? AND status IN ('AWAITING_BUYER','CONFIRMED') AND window_end > ?`). It sets `status = 'CONFIRMED'`, moves `version` on by one, and replaces only the fields that were sent, using `COALESCE(?n, column)`, so a one-tap confirm never wipes saved details.
5. If nothing matched, the card is read again. A different `version` gives `CONFLICT` (409) with the fresh customer card in `card`, and nothing is saved. Exception: if the fresh card is already `CONFIRMED` and this request only wanted a yes (two taps at once), the answer is 200 with that card.

A successful answer is the customer's card (the same fields as `GET`), so the screen can show it at once. It does not change `buyer_seen_at`, the PIN, the PIN tries or the window.

**Asking for a new time (`POST /api/card/reschedule`).** Customer token only (vendor and rider get `FORBIDDEN`). The body is `{ "version": n, "windowStart"?: seconds, "note"?: string }` and needs a time, a note or both (the shared `rescheduleSchema`). In order:

1. A pass already `RESCHEDULE_REQUESTED` that holds exactly this request answers **200** with the current card, even from a stale page. A second tab or a retry is not an error and does not move `version`.
2. The status must allow it (`AWAITING_BUYER` or `CONFIRMED`), or `NOT_ALLOWED`. A request already waiting cannot be asked again until the vendor answers.
3. A `windowStart`, if sent, must be in the future (else `INVALID_INPUT`, `fields.windowStart`: "That time has already passed. Pick a later time."), within 14 days, and not the window already set. The time the pass is set for may already be over: asking for a later one is still allowed. The server does not force slot alignment.
4. One `UPDATE` sets `status = 'RESCHEDULE_REQUESTED'`, `reschedule_start` and `reschedule_note` (both replaced, so an old request never lingers), and moves `version` on by one. It only matches if `version` is still the one the customer saw and the status is still open.
5. If nothing matched, the card is read again. A different `version` gives `CONFLICT` (409) with the fresh customer card, unless that card already holds this request (200).

A successful answer is the customer's card. The rider's pass shows DO NOT GO from that moment.

**Leaving the opt-in list (`DELETE /api/card/contact`).** Vendor token only (customer or rider get `FORBIDDEN`). No body and no `version`: it removes the row in `vendor_leads` for the vendor number on this pass, in any status, and leaves the pass as it was (`version` does not move). It answers **200** with the fresh vendor card, `contactOptIn: false`, also when the number was not on the list, so a retry is safe. There is no `PUT`: joining the list happens only through the tick box when a pass is made (DECISIONS 047).

**Daily counts.** The Worker writes anonymous totals to `daily_counts` (by Lagos day), best effort: a failure is logged (message only) and never fails the request.

| Metric | Counted when |
|---|---|
| `card_created` | A new card is really made, never on a repeat. |
| `buyer_opened` | The customer's first open (the `seen` call that sets `buyer_seen_at`). |
| `buyer_responded` | A pass leaves `AWAITING_BUYER` through a yes or a new-time request. Asking for a new time after confirming is not a second response. |
| `delivered` | The PIN delivery that really closes the pass (not a repeat of the same PIN, and never a delivery the vendor closed without the PIN). |
| `growth_click` | Every `POST /api/events/growth`. It counts taps, not people. |

**Growth prompt taps (`POST /api/events/growth`).** No token. The body and headers are never read, so no personal data arrives. It adds one to today's `growth_click` and answers **204** with no content, also when the count could not be saved. Any other method is `GONE`. It can be called by anyone, so the total is rough. More than 10 calls a minute from one IP address are `RATE_LIMITED` and not counted (DECISIONS 053, 058).

**Delivering (`POST /api/card/deliver`).** Rider token only (customer or vendor get `FORBIDDEN`; a replaced, wrong or missing rider link gets `GONE`). The body is `{ "pin": "0000" }`, exactly four digits, checked before anything else, so a badly typed PIN never spends a try (`INVALID_INPUT`). No `version` is sent. In order:

1. The same PIN again on a pass that it already delivered (a double tap, or a retry after a lost reply) answers **200** with the rider's card, spends nothing and changes nothing. Any other PIN on a delivered pass is `NOT_ALLOWED`.
2. Only a `CONFIRMED` pass can be delivered with a PIN (`deliverWithPin` in `shared/status.ts`), because the customer sees the PIN only after saying yes. Awaiting, new time requested, cancelled or delivered gives `NOT_ALLOWED` (409) and spends nothing. The window does not matter: a late rider can still deliver, until the pass expires (`GONE`).
3. Five tries used: `PIN_LOCKED` (423), even for the correct PIN.
4. **Step 1, one atomic `UPDATE`:** adds one to `pin_attempts` only while it is under five, the pass is confirmed, the rider link is current and the pass has not expired, and returns the real PIN and the tries used. The try is spent before the guess is looked at, so 20 guesses at once can have at most five checked; the rest get `PIN_LOCKED`.
5. A wrong guess answers `WRONG_PIN` (422) with `triesLeft` (5 minus the tries used, never below 0). The pass does not change and `version` does not move.
6. **Step 2, a second `UPDATE`:** sets `DELIVERED`, `delivered_at`, `delivered_via = 'PIN'` and adds one to `version`, only if the pass is still confirmed and the rider link is still current. If nothing changed (the vendor cancelled or swapped riders in between), the answer is `NOT_ALLOWED`, unless another tap with this PIN just delivered it, which is 200.

A successful answer is the rider's card (status `DELIVERED`, no PIN). Too many tries in a minute are `RATE_LIMITED` before a try is spent; the five-try lock is the exact limit.

**Adding or swapping the rider (`PUT /api/card/rider`).** Vendor token only (customer or rider get `FORBIDDEN`; a wrong or missing link gets `GONE`). The body is `{ version, riderName, riderPhone }`, and **both** are required: this endpoint replaces the rider, it never clears it (a pass with no rider gets its first one the same way). The name is trimmed and the number is written as 234XXXXXXXXXX. Fields not listed here (`status`, the PIN, `riderVersion`) are ignored. In order:

1. A delivered or cancelled pass gives `NOT_ALLOWED` (409) and changes nothing.
2. One `UPDATE` does the work, and it only matches if the `version` is still the one the vendor saw and the pass is not finished (the statement is in DATA_MODEL §3). It sets the new name and number, adds one to `rider_version`, sets `pin_attempts` back to 0 and adds one to `version`.
3. If nothing matched, the card is read again. A different `version` gives `CONFLICT` (409) with the fresh vendor card in `card`, and nothing is saved. Sending the same request twice gives `CONFLICT` the second time, and that card already holds the rider, so the screen counts it as saved.

A successful answer is the vendor's card (the same fields as `GET`). Its `links.rider` is the **new** rider's link. Every earlier rider link, including one shared before any rider was added, stops working at once (`GONE`), so the vendor has to send the new one. The vendor and customer links do not change. The PIN tries start again at 5, so a pass locked on the old rider is not locked for the new one. The status, the window, the directions and the PIN do not change. The same person entered again is a swap too: it gives a new link and kills the old one.

**Answering a new time (`POST /api/card/reschedule/approve` and `POST /api/card/reschedule/decline`).** Vendor token only (customer or rider get `FORBIDDEN`; a wrong or missing link gets `GONE`). The body is `{ "version": n }` and nothing else is read: the time to approve comes from the saved request, never from the body. In order:

1. A `version` that is not the card's current one gives `CONFLICT` (409) with the fresh vendor card in `card`, whatever the status is now, and nothing is saved. This comes before the status check, so an old screen is told to reload with the new card rather than that the action is gone.
2. The status must be `RESCHEDULE_REQUESTED` (`approveReschedule` and `declineReschedule` in `shared/status.ts`), or `NOT_ALLOWED` (409).
3. **Approve only:** a request that holds only a note has no time to approve and gives `NOT_ALLOWED`; the vendor declines it or sets another window. A requested time that has passed since the customer asked, or that the pass would not live to see (§5), gives `INVALID_INPUT` with `fields.windowStart`, so the screen can say why and offer another time.
4. One `UPDATE` does the work, and it only matches if the `version` is still the one the vendor saw and the pass is still `RESCHEDULE_REQUESTED` (approve also checks that the saved time is the one it was given). Approve sets the window to the requested time, works out `window_end` and `expires_at` again, clears both request fields, sets `CONFIRMED` (the customer asked for this time) and adds one to `version`. Decline sets `AWAITING_BUYER`, clears both request fields and adds one to `version`; the window and the expiry stay. A confirmed customer who asked for a new time and is declined must say yes again.
5. If nothing matched, the card is read again. A different `version` gives `CONFLICT` with the fresh vendor card; anything else is `NOT_ALLOWED`.

**Changing the window (`PUT /api/card/window`).** Vendor token only. The body is `{ "version": n, "windowStart": seconds }`. It works on any open pass, including one with a request waiting (setting another window is how a vendor answers a request with a different time). In order:

1. A `version` that is not current gives `CONFLICT` with the fresh vendor card, as above. This comes first so that a retry after a lost reply, which carries the old version, is told the pass already changed instead of "that is the time already set".
2. The status must allow it (`changeWindow`), or `NOT_ALLOWED`.
3. `windowStart` is checked like a new pass (not over, within 14 days) and must fit the pass's life (§5), or `INVALID_INPUT` with `fields.windowStart`. The time the pass already has is refused with `fields.windowStart`: "That is the time already set. Pick a different time." (Moving a confirmed pass to its own time would only take back the customer's yes; to turn down a request, use decline.)
4. One `UPDATE` sets the window, `window_end` and `expires_at`, clears both request fields, sets `AWAITING_BUYER` and adds one to `version`. The customer must say yes to the new time, and the rider cannot close the pass with the PIN until they do. It only matches if the `version` is still the one the vendor saw and the pass is still open.
5. If nothing matched, the card is read again, as above.

A successful answer from all three is the vendor's card (the same fields as `GET`). The rider's link, the PIN, the PIN tries and the saved directions do not change. Sending the same request twice gives `CONFLICT` the second time, and that card already holds the answer, so the screen counts it as saved. No daily count is written.

**Closing a pass (`POST /api/card/cancel`, `POST /api/card/delivered-no-pin` and `DELETE /api/card`).** Vendor token only (customer or rider get `FORBIDDEN`; a wrong or missing link gets `GONE`). The bodies are `{ "version": n }` for cancel and delete and `{ "version": n, "reason": string }` for the no-PIN delivery; fields not listed here (`status`, the PIN, `deliveredVia`) are ignored. For cancel and no-PIN delivery, in order:

1. The body is checked. A missing, blank or over-200-character `reason` gives `INVALID_INPUT` with `fields.reason` ("Say why you are closing this without the PIN." or "Use 200 characters or fewer."), and nothing is saved. The reason is trimmed.
2. A `version` that is not the card's current one gives `CONFLICT` (409) with the fresh vendor card in `card`, whatever the status is now, and nothing is saved. This comes before the status check, as in the three T4.4 answers.
3. The status must be open (`AWAITING_BUYER`, `CONFIRMED` or `RESCHEDULE_REQUESTED`: `cancel` and `deliverWithoutPin` in `shared/status.ts`), or `NOT_ALLOWED` (409). A delivered or cancelled pass never changes.
4. One `UPDATE` does the work, and it only matches if the `version` is still the one the vendor saw and the pass is still open. **Cancel** sets `CANCELLED`. **No-PIN delivery** sets `DELIVERED`, `delivered_at`, `delivered_via = 'NO_PIN'` and `no_pin_reason` together, as the table's `CHECK`s require. Both clear `reschedule_start` and `reschedule_note`, and add one to `version`. The PIN, the PIN tries (a locked pass can be closed), the window, the directions and the rider's link do not change.
5. If nothing matched, the card is read again. A different `version` gives `CONFLICT` with the fresh vendor card; anything else is `NOT_ALLOWED`.

A successful answer is the vendor's card (the same fields as `GET`): status `CANCELLED`, or `DELIVERED` with `delivered: { at, via: 'NO_PIN', reason }`. Sending the same request twice gives `CONFLICT` the second time, and that card already holds the answer, so the screen counts it as saved. The customer's and the rider's cards show `CANCELLED` or `DELIVERED` as for any other close: **the reason and the word "without PIN" are the vendor's alone**. After a no-PIN delivery the rider's PIN is `NOT_ALLOWED` and spends no try. Nobody is messaged: the customer and the rider see the change when their pages next ask. No daily count is written.

**Deleting (`DELETE /api/card`).** In any status, delivered and cancelled included. After the same `version` check as above, one `DELETE ... WHERE id = ? AND version = ?` removes the row, and the answer is `200 { "deleted": true }` (there is no card to return). All three links stop working at once: every later call, from any role, is `GONE`, so a retry after a lost reply is `GONE`, and the screen counts that as deleted. A `version` that is not current gives `CONFLICT` with the fresh vendor card and the pass stays. A pass still open when it is deleted leaves the customer and the rider on an unavailable link with no explanation, so the vendor's screen warns first (T4.5 screen).

**Retries from the form:** the browser makes `requestId` once and reuses it only while the details are unchanged. If the vendor edits anything after a failed send, a new `requestId` is made, because the server answers a repeated id with the original card and would silently drop the edit. The browser gives up after 10 seconds (`TIMEOUT`) and treats a failed fetch as `OFFLINE`.

**Validation:** every body above has a Zod schema in `shared/schemas.ts`, used by both the Worker and the forms. An empty optional text box counts as not sent. Rider name and number come together or not at all (when a pass is created; `PUT /api/card/rider` needs both). `lat` and `lng` come together. `INVALID_INPUT` carries `fields` from `fieldErrors()`, one plain-words message per field. Phone fields accept any common way of typing a Nigerian mobile number and arrive normalised.

## 3. Response shapes

The TypeScript types live in `shared/card.ts`. Each role has its own serializer in `worker/lib/serialize.ts`, which names every field it returns.

```ts
type Status = 'AWAITING_BUYER' | 'CONFIRMED' | 'RESCHEDULE_REQUESTED' | 'DELIVERED' | 'CANCELLED';

interface BaseCard {
  passNo: string;        // first 4 letters or digits of the card id ("-" and "_" skipped), display only
  version: number;
  status: Status;
  serverNow: number;     // so "window passed" does not trust the phone clock
  vendorName: string;
  buyerName: string;
  item: string;
  windowStart: number;
  windowEnd: number;
  rider: { name: string; phone: string } | null;
}

interface Place {
  landmark: string | null;
  gateCode: string | null;
  instruction: string | null;
  lat: number | null;
  lng: number | null;
}

type CustomerCard = BaseCard & Place & {
  role: 'c';
  vendorPhone: string;
  deliveryPin: string;
  reschedule: { windowStart: number | null; note: string | null } | null;
};

type RiderCard = BaseCard & Place & {
  role: 'r';
  vendorPhone: string;
  buyerPhone: string | null;
  pinTriesLeft: number;
};

type VendorCard = BaseCard & Place & {
  role: 'v';
  vendorPhone: string;
  buyerPhone: string | null;
  buyerSeenAt: number | null;
  reschedule: { windowStart: number | null; note: string | null } | null;
  pinLocked: boolean;
  delivered: { at: number; via: 'PIN' | 'NO_PIN'; reason: string | null } | null;
  contactOptIn: boolean;
  links: { vendor: string; customer: string; rider: string };  // paths like /c/#token; the page adds its own address
};

interface ApiError {
  error: { code: ErrorCode; fields?: Record<string, string>; triesLeft?: number };
  card?: CustomerCard | RiderCard | VendorCard;  // sent with CONFLICT
}
```

## 4. Error codes

| Code | HTTP | UI response |
|---|---|---|
| `INVALID_INPUT` | 400 | Field errors |
| `FORBIDDEN` | 403 | Unavailable screen |
| `GONE` | 404 | Unavailable screen (expired, deleted, bad or replaced link) |
| `CONFLICT` | 409 | "This pass changed", show new card |
| `NOT_ALLOWED` | 409 | Action no longer possible, reload |
| `WRONG_PIN` | 422 | Tries left |
| `PIN_LOCKED` | 423 | "Ask the vendor to confirm delivery" |
| `RATE_LIMITED` | 429 | Wait a minute |

**Which requests can be `RATE_LIMITED` (DECISIONS 058).** `POST /api/cards`: 20 a minute per IP address. Every `/api/card` request that is not a `GET`: 20 a minute per pass and role, checked after the token, before the body. `POST /api/events/growth`: 10 a minute per IP address. Nothing is saved or counted when refused.
| `UNAVAILABLE` | 503 | Server down or daily limit |

`OFFLINE` and `TIMEOUT` (10s) are decided by the browser.

## 5. Server rules

- A window must end in the future and start no more than 14 days ahead (`checkWindowStart` in `shared/windows.ts`; `ENDED` or `TOO_FAR`).
- Any window change sets `expires_at` again (including the 21-day cap).
- Changing or approving a window clears `reschedule_start` and `reschedule_note`. Declining a request clears them too.
- A new window must leave the pass alive while it runs: its `expires_at` (72h after the window, capped at 21 days from creation) must fall after the window's end (`lifetimeCoversWindow` in `shared/windows.ts`; `TOO_OLD`). Only an old pass can fail this.

## 6. Demo data

Vendor "Ada's Closet" with five passes, one per status: sneakers for Tunde (awaiting), Ankara set for Chioma (confirmed, gate code `B-2291`, "Blue gate opposite the pharmacy"), hair bundle for Ibrahim (new time requested), perfume for Funke (delivered), shoes for Emeka (cancelled). Include one with a very long name and landmark, one with no rider, and one open-street delivery with a landmark and no gate code.
