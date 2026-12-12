# T0.5 Spike: WhatsApp and friends

Question: do GPS, saved data and link fragments work where DropNod links will be opened?

**Context (December 2026):** a link in a normal WhatsApp chat opens in the phone's default browser. WhatsApp's in-app browser covers only some links (certain business links on iPhone); a full in-app browser for any chat link is still in development. X's app does open links in its own browser. So we test the default browser and X as well as WhatsApp Status.

## How to run

1. `yarn deploy:site`
2. Send `https://dropnod.pages.dev/spike/#abc123` to yourself on WhatsApp.
3. For each place you open it (chat link, Status link, X app link, typed in browser): choose where from the list, press 1 to 4, tap the three links, copy the results box.
4. Close the browser, reopen the same link, press 3 again: "Earlier save found" shows whether storage survived.
5. Repeat step 3 once with location permission denied.

## Results (fill in)

| Opened from | Fragment arrives | Hidden by replaceState | Storage survives reopen | GPS | tel / wa.me / Maps open the right app |
|---|---|---|---|---|---|
| WhatsApp chat link (opens default browser) | Yes (Android, iOS) | Yes | Yes | Works | All open (Android, iOS) |
| WhatsApp Status link (opens default browser) | Same as chat | Same | Same | Same | Same |
| WhatsApp business message link (opens default browser) | Same as chat | Same | Same | Same | Same |
| Typed in browser / other | Same as chat | Same | Same | Same | Same |
| X app browser, Android | Yes | Yes | Yes | **Denied at once (about 18 ms)** | All open, `tel:` works |
| X app browser, iPhone | Yes | Yes | Yes | **Denied at once** | **`tel:` does not open**; WhatsApp and Maps open |

Reported by Joshua, 12 December 2026. Not recorded per phone model. Storage survival in the X browser was reported together with the others, not separately.

## Conclusions

- WhatsApp links (chat, Status, business message) open in the default browser, so GPS, storage and fragments behave as in Chrome or Safari. The riskiest assumption in the plan did not fail.
- The X app's browser blocks location immediately on both platforms and `tel:` fails on iPhone. It is the only place that breaks anything.
- The browser inside X keeps its own storage, separate from Chrome or Safari. A vendor who creates passes there will not see them later in their normal browser (the private `/v/#token` link recovers them).

## What changed in the design

- GPS denied is fast and silent in some browsers. Say so in plain words and offer the landmark box or "Open in your browser". Never leave the button spinning.
- The rider's Call button always shows the number as text as well, so it can be copied when `tel:` fails.
- After creating a pass, the vendor is told to send their private link to themselves on WhatsApp ("Save my link").

## Decisions that depend on the results (answered above)

- Fragment missing anywhere: capability links need a fallback (`?t=` query plus `Referrer-Policy: no-referrer`).
- Storage lost on reopen: the vendor logbook needs a "bookmark this page" prompt and an export link.
- GPS blocked or slow: the typed landmark must stay the primary way to say where to stop; GPS stays optional (already the design).

## Cleanup

Done: `app/spike/`, `shared/spikeReport.ts` and `tests/spike-report.test.ts` were removed after the results were written down (they are in git history under the T0.5 spike commit).
