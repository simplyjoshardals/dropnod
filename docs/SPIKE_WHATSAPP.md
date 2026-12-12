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
| WhatsApp chat link | | | | | |
| WhatsApp Status link | | | | | |
| X app link | | | | | |

Phone and OS version: 

## Decisions that depend on the results

- Fragment missing anywhere: capability links need a fallback (`?t=` query plus `Referrer-Policy: no-referrer`).
- Storage lost on reopen: the vendor logbook needs a "bookmark this page" prompt and an export link.
- GPS blocked or slow: the typed landmark must stay the primary way to say where to stop; GPS stays optional (already the design).

## Cleanup

After the results are written down, delete `app/spike/`, `shared/spikeReport.ts` and `tests/spike-report.test.ts`.
