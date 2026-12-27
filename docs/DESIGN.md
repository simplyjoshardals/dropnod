# DESIGN.md: DropNod

*Product: DropNod. Direction: Gate Pass. Paste this into every UI prompt. Confirm the domain and handle before publishing.*

**Idea:** every delivery is a visitor's pass. The gate is the picture, not a requirement: it works for estates and open streets alike. The barrier shows the state, one big word says what to do, and the pass holds the details.

**Never:** gradients, glass effects, soft drop shadows, stock illustrations, emoji, default component-library styling, Pidgin spellings.

## 1. Tokens

```css
/* app/globals.css (Tailwind v4 @theme; see "Verify" below) */
@import "tailwindcss";

:root {
  --ground: #F2F1EC;  --paper: #FFFFFF;  --ink: #121212;  --ink-soft: #3D3D39;
  --go: #0A5A33;      --on-go: #FFFFFF;
  --wait: #FFC400;    --on-wait: #121212;
  --stop: #A30F16;    --on-stop: #FFFFFF;
}
@media (prefers-color-scheme: dark) {   /* night gate */
  :root {
    --ground: #121412; --paper: #1C1F1C;  --ink: #F2F1EC;  --ink-soft: #C9C8C0;
    --go: #5BE38A;     --on-go: #06210F;
    --wait: #FFD23F;   --on-wait: #121212;
    --stop: #FF9C94;   --on-stop: #2A0505;
  }
}
@theme inline {
  --color-ground: var(--ground); --color-paper: var(--paper);
  --color-ink: var(--ink);       --color-ink-soft: var(--ink-soft);
  --color-go: var(--go);         --color-on-go: var(--on-go);
  --color-wait: var(--wait);     --color-on-wait: var(--on-wait);
  --color-stop: var(--stop);     --color-on-stop: var(--on-stop);
  --font-display: var(--font-shoulders), "Arial Narrow", sans-serif;
  --font-body: var(--font-atkinson), system-ui, sans-serif;
  --radius-control: 8px;
  --radius-pass: 10px;
}
```

| Token | Rule |
|---|---|
| Type scale | 16 body, 20 lead, 30 window, 40 PIN, 64 question, 72 gate code, 96 verdict. Written in `rem` (1rem = 16px), so a larger browser text size scales everything. Page and pass padding stay 20px so the text column does not shrink |
| Display font | Big Shoulders 800 (Google renamed it from "Big Shoulders Display"): verdicts, times, codes. Never body text |
| Body font | Atkinson Hyperlegible 400 and 700 |
| Font loading | Self-hosted `.woff2` files in `app/fonts/` through `next/font/local` (latin only; other glyphs, such as some Yoruba diacritics, fall back to the system font) |
| Spacing | 4, 8, 12, 16, 20, 32, 48. Page padding 20px |
| Borders | 2px ink for controls, 3px for the gate code box, 2px dashed for tear lines |
| Elevation | None. Separate with borders and solid blocks |
| Focus | 3px outline in `--ink`, 2px offset. Closing a dialog, or backing out of a form, returns focus to the button that opened it |
| Tap targets | At least 48×48px for every button, link and control that stands on its own. A link inside a sentence keeps the line's height |

**Dark mode** is a gate at night: dark ground, bright reflective status colours with dark text. The barrier stripes stay `#A30F16` and white in both modes.

## 2. Layout

- One column, 360px first, `max-width: 440px`, centred on larger screens.
- At 768px and up: the landing page puts the explanation beside the live pass. Card screens stay one column.
- Order on every card screen: verdict, barrier, what you need now, actions, the rest.
- Primary action visible without scrolling on a 360×640 screen. Use a shorter headline size under 700px height. **Exception: `/new`**, a long form, ends with its button. A sticky bar was rejected because it covers fields when the keyboard opens.
- Choice buttons size their columns in `rem`, so with larger text they stack into one column instead of squeezing.

## 3. Signature component: `Barrier`

| State | Arm | Used for |
|---|---|---|
| `down` | Level | Awaiting, reschedule, cancelled |
| `lifting` | Rises 9° | The moment of confirmation |
| `up` | Raised 9° | Confirmed, delivered |

Decorative (`aria-hidden`). The state is always also written in words.

Implementation (`components/Barrier.tsx`): fixed 112px height so nothing shifts; ink post plus a striped arm (red `#a30f16` and white, the same in light and dark); arm pivots at its left end; `lifting` and `up` both end at -9°; 600ms ease transition, switched off under `prefers-reduced-motion`. The arm bleeds to the right screen edge.

**Icons in code:** import each from its own file, `@/components/icons/HouseIcon`, never from `@phosphor-icons/react` (059). They work in server and client components. Give `weight` and `size`. For a new icon or weight, add it to `scripts/icons.mjs` and run `node scripts/icons.mjs`.

### Verdicts

| Card state | Customer sees | Rider sees | Colour |
|---|---|---|---|
| Awaiting | CAN YOU RECEIVE YOUR {ITEM}? | NO REPLY YET: call first | wait |
| Confirmed | DELIVERY CONFIRMED | GO | go |
| Reschedule requested | NEW TIME REQUESTED | DO NOT GO | stop |
| Delivered | DELIVERED | DELIVERED | go |
| Cancelled | CANCELLED | DO NOT GO | stop |
| Awaiting or confirmed, time over | THAT TIME HAS PASSED | CALL FIRST | wait |

On the customer pass the verdict is the heading, in ink; the barrier and the words carry the state. A live pass whose time is over reads THAT TIME HAS PASSED.

Vendor wording (verdict on the vendor's pass, T4.1):

| Vendor's pass | Verdict | Colour | Line under it |
|---|---|---|---|
| Awaiting | NO REPLY | wait | "{customer} has not said yes yet." |
| Awaiting, time over | TIME PASSED | wait | "{customer} did not reply before {time}." |
| Confirmed | CONFIRMED | go | "{customer} confirmed." |
| Confirmed, time over | TIME PASSED | wait | "The time was {time}. It is not delivered yet." |
| Confirmed, five wrong PINs | PIN LOCKED | stop | "{rider} used all 5 tries. Only you can mark it delivered or cancel it." |
| New time requested | WANTS A NEW TIME | wait | "{customer} asked to move this delivery." |
| Delivered with the PIN | DELIVERED | go | "With the customer's PIN, {when}." |
| Delivered without the PIN | DELIVERED WITHOUT PIN | wait | "Closed {when}. Reason: {reason}." |
| Cancelled | CANCELLED | stop | "You cancelled this delivery." |

A locked PIN outranks a time that is over.

## 4. Component patterns

| Component | Pattern |
|---|---|
| `Button` | At least 56px tall, 16px side padding (fixed in px, so large text keeps its width), icon + verb. `primary` (solid), `secondary` (2px border), `danger` (stop colour). While sending: label changes to "Sending…", width fixed |
| `Field` | Label above, 56px input, 2px border, error below with a warning icon. Never placeholder as label |
| `PassBlock` | Paper section separated by dashed tear lines |
| `DirectionsBlock` | "Where should the rider stop?": the form, its location states, and the saved summary with "Change directions" |
| `WhenPicker` | Which day (Today, Tomorrow, Other day with a date box) and which two-hour window, written like "When" on `/new`. Nothing is chosen at first; a window that is no longer on offer is dropped. Used by `RescheduleBlock` |
| `RescheduleBlock` | The customer's "Ask for a new time" form on `/c/#`: `WhenPicker`, "Message for {vendor}" (optional), "Send request" and "Go back" |
| `RiderBlock` | The vendor's rider on `/v/#`: the contact with "Change rider", or "No rider added yet." with "Add rider"; the form (name, number); and, after a save, a block with "Send to {rider}" above the contact |
| Warning line | Bold text with a warning icon and no box, for a consequence the person must read before they act ("{rider} loses access to this pass as soon as you save."). It is not an alert: `Notice` is for a result (an error, offline, a conflict) |
| `CodeBlock` | Gate code or PIN in display font with letter spacing, "Copy" button (left out for the customer's PIN, which is read out). `size="gate"`: up to 72px in a 3px box, smaller for longer codes, wrapping beyond 8 characters |
| `ContactBlock` | Name and role, an optional line under the name, the number as text, "Call" (and "WhatsApp" for the seller on the customer's pass once the time has passed), and optionally one more button after them (the vendor's "Change rider"). Customer, rider and vendor passes |
| `VerdictHeader` | The coloured top of the rider's and the vendor's pass: "Delivery pass" and the number, the verdict, the reason, one small line. Only "Go" gets the largest size |
| `RiderPass` | The rider's verdict (with the time), directions, map link, PIN entry and customer contact |
| `AnswerBlock` | The vendor's answer to a new-time request, inside "Time they asked for" (or "Their request" when it holds only a note): "Approve this time", "Set another time", "Keep the old time", and the line under them. Also `ChangeTimeBlock` ("Change time" on a pass with no request, drawn inside the customer's block) and `AnswerFollowUp` (the block that comes first after an answer: what holds now and "Send to {customer}") |
| `MoveTimeForm` | The vendor's "Set another time" form: a warning line, `WhenPicker` with nothing chosen, "Set this time" and "Go back" |
| `VendorPass` | The vendor's verdict, the new time asked for with its answers (`AnswerBlock`), customer contact (with "Change time"), the rider (`RiderBlock`), directions, "Send the links again", "Finish without the PIN" (`CloseBlock`) and "Delete this pass" (`DeleteBlock`) |
| `CloseBlock` | The vendor's "Finish without the PIN" on an open pass: "Mark as delivered" (outlined; solid when the PIN is locked) and "Cancel delivery" (`danger`), each asking first in a `Dialog`. Also holds the two dialogs |
| `DeleteBlock` | The vendor's "Delete this pass", last on every pass: "Delete pass" (outlined, so the page's one solid red button is "Cancel delivery"), asking first in a `Dialog` |
| `PassDeleted` | What `/v/#` shows once the vendor has deleted the pass: "Pass deleted" and "The three links for this pass no longer work." Not the "link is not working" screen, since the vendor chose it |
| `StaleBar` | An outlined notice with "Check again", above a rider or vendor pass whose latest check failed |
| `PinEntry` | The rider types the customer's 4-digit PIN: number keyboard, digits only, tries left, locked, not yet recorded |
| `ContactOptOut` | Under the vendor's pass, only for a number on the opt-in list: one line and an underlined "Stop contacting me", with no box or heading (named "Messages from DropNod" for screen readers). Removing, failed (notice, button stays) and done (focus moves to the line) |
| `Badge` | Used only in the logbook: filled icon + the vendor verdict's word, on its colour. "Couldn’t check" is outlined, with a cloud-slash icon. Icons: new time `ClockClockwise`, cancelled `XCircle`, delivered `SealCheck` (without PIN `Warning`), PIN locked `Password`, time passed `Clock`, confirmed `HouseLine`, no reply `Hourglass` |
| `Dialog` | Native `<dialog>` opened with `showModal()` while it is drawn, for ending a pass only: cancel, delete, and closing without the PIN (all three cannot be undone). Title in display type, a warning line, then the buttons. Focus starts on the safe button (marked `data-autofocus`), or in the reason box. Esc and a tap outside close it, but not while a send is under way. Focus goes back to the button that opened it. The tests stub `showModal` (`tests/helpers/dialog.ts`), since jsdom has none |
| `Notice` | Inline full-width bar for offline, conflict and errors. No floating toasts. Tones: wait, stop, and plain (outlined, for use beside a verdict block of the same colour) |
| `ChoiceButtons` | Real radio buttons drawn as large buttons in a fieldset with a legend. Used for day and time window. Times in the display font. Columns stack when text is large |
| `LinkButton` | A real link drawn as a button, opens in a new tab. Used for the WhatsApp buttons so they work in in-app browsers |
| `CopyButton` | "Copy" beside a link; says "Copied". If the browser blocks copying, it selects the link and says "Press copy" |
| `ShareButtons` | Send to the customer, send to the rider, (optionally) send to yourself, and the links to show or copy. Used right after creating a pass and for "Send the links again". On the seller's pass "Send to customer" is solid only while there is no reply, and no "Opens WhatsApp with …" line is shown for a known number (049) |
| `SharePanel` | The created state of `/new`: a green box that is the page heading, `ShareButtons`, "See this delivery" (secondary, to the seller's pass), "Create another pass" |
| `CardMessage` | Full-width block for a link that did not load: stop colour for an unavailable link (never says why), wait colour with "Try again" for offline, timeout, server down and rate limited |
| `CustomerPass` | What `/c/` shows once loaded (including "I need a new time"), and its matching loading skeleton (same height class of blocks, so nothing jumps) |
| `Fold` | Native `<details>` for optional fields (customer's number, rider). Opens itself when it holds an error |
| `Skeleton` | A blank pass with the barrier down; no shimmer |
| `PassPreview` | The example pass on `/`: the box "Try it: your customer’s name", then a pass marked "Example" with "For {first name}", the item and time, and a `wait` strip "Waiting for {first name}’s yes". Empty box: "Tunde". A name is cut short only when its line has no room left, so nothing moves. Not the real pass: it has no number, PIN or contacts |
| `Guide` | The text page used by the two guides (056): “DropNod” link home, a large heading, one line, the guide, then a dashed line, one sentence about DropNod and the primary “Make a delivery pass” button |
| `Logbook` | "Your deliveries": rows ruled with solid 2px lines inside a pass border (dashed lines stay for tear-offs within one pass). Each row is one link, stacked: day (bold, soft), time window (display, 30px), customer's first name and item, `Badge`. The focus ring is inset. "Create a pass" sits under the rows, and in the empty state |
| `GrowthPrompt` | Under the customer’s pass, outside its border: “You sell too?” and an underlined link (not a button) to `/new` in a new tab. Absent while the pass awaits an answer (053) |

**Icons:** Phosphor, `bold` for actions, `fill` for status, from `components/icons/` (059).

| Meaning | Icon | Meaning | Icon |
|---|---|---|---|
| Brand, header | `SecurityCamera` | Rider | `Motorcycle` |
| Confirm | `HouseLine` | Call | `Phone` |
| New time | `ClockClockwise` | Gate code | `Key` |
| Landmark | `MapPin` | Navigate | `NavigationArrow` |
| PIN | `Password` | Delivered | `SealCheck` |
| Offline | `WifiSlash` | Error | `Warning` |
| WhatsApp send | `WhatsappLogo` | Copy | `Copy` |

## 5. Screens and states

All card screens (`/v/#`, `/c/#`, `/r/#`) share: loading (blank pass), slow after 5s, offline (marked "may be out of date"; buttons stay on and say what went wrong when tapped), unavailable, conflict, rate limited, server down, window passed.

| Screen | Content | Its own states |
|---|---|---|
| `/` | What DropNod is and who it is for, an example pass that prints the customer's name as you type, "Make a delivery pass", and how it works in three lines (046) | default, without JavaScript, long name, name carried back |
| `/new` | "New delivery pass" (no barrier: it would never move here), in four parts. You (business name, WhatsApp number, both remembered on this device). The customer (name, item; number folded away). When (Today preselected, or Tomorrow, or Other day with a date up to 14 days ahead; then six two-hour windows from 8AM to 8PM, with ended ones hidden; defaults to Tomorrow when nothing is left today). The rider (folded away). Then the opt-in tick (unticked) and "Create pass". All times are Lagos time. The created state is the share panel: "Send to customer" (primary, opens the customer's chat when their number was given, otherwise WhatsApp's contact picker), "Send to rider" (same rule), "Save my link" (sends the private vendor link to the vendor's own number), each with one line saying where it goes, then a folded "Show or copy the links" with a Copy button per link, then "See this delivery" and "Create another pass" | empty, field errors, sending, send failed (offline, timeout, server), created, storage blocked |

**Form validation (`/new`).** Errors follow what is typed. A box's error first shows when the person leaves the box (never mid-word), or for every box after a press of "Create pass". From then on it re-checks on every keystroke and disappears the moment the value is valid, with no need to submit. The bar above the button ("Some details need fixing. Check the boxes marked above.") appears only after a press of "Create pass" and disappears when nothing is wrong. A server error on a box clears as soon as that box is edited. A fold that opened to show an error stays open.

**Tick box and date box.** The tick box is our own (`.tick` in `globals.css`): ink border, ink fill when ticked, and a tick drawn in the ground colour, so it reads in light and dark. The browser's own tick is drawn white on iPhone and vanishes on a light box in dark mode. The date box is our own too (`DateField`): the phone's date control is kept for picking but made invisible and laid over the box, so a tap opens the phone's calendar, while what is shown is our text, always written as `Wed 30 Dec 2026` with a calendar icon. Phones otherwise write the date in their own order (12/31/2026 on one, 31 Dec 2026 on another) and place it differently inside the box; Safari also draws a bare date box as a small pill. Both were found on real iPhone and Android screenshots.

**Number boxes (`/new`).** Numbers that start with 0 are spaced as they are typed, as `0803 123 4567` (4-3-4, at most 11 digits), and the cursor stays where the person is typing, also when editing in the middle. Pasted numbers with dashes or brackets are re-spaced. Numbers typed in another form (`+234…`, `234…`, `803…`) are left exactly as typed, and are accepted. The server still receives and stores only the normalised `234…` form.
| `/v/` | Gate logbook of today and upcoming, plus older passes still open. Order: new time asked for, PIN locked, open passes still to come, open passes whose time has passed, delivered and cancelled; earliest first in each group (045) | empty, partial, storage blocked |
| `/v/#` | Pass, customer opened or not, rider add/swap (T4.2), reschedule actions (T4.4), cancel and no-PIN delivery (T4.5), send the links again, "Stop contacting me" (T6.2) | 5 statuses, PIN locked, delivered with or without PIN |
| `/c/#` | Question with day and time, buttons or PIN, then where the rider stops, seller and rider contacts (and "Tell {seller} you said yes" under the PIN) | one-tap confirmed, details saved, locating, GPS denied, weak GPS, new time form |

**Every customer screen and how to see it locally.** Start `yarn dev:api` and `yarn dev`, make a pass at `/new`, open its customer link, then:

| Screen | How |
|---|---|
| Awaiting reply | `yarn try:status AWAITING_BUYER` |
| Confirmed, with PIN and raised barrier | `yarn try:status CONFIRMED` |
| Tap Yes for real (the barrier lifts) | `yarn try:status AWAITING_BUYER --future`, reload, tap "Yes, I can receive it". Run it again to try once more |
| "This pass changed" notice | open the link in two tabs, then in a terminal: `yarn wrangler d1 execute dropnod --local -c worker/wrangler.jsonc --command "UPDATE cards SET version = version + 1"`, then tap Yes in a tab that was already open |
| "Not confirmed yet" (offline) | open the link, switch on flight mode, tap Yes |
| New time requested, with a time and a note | `yarn try:status RESCHEDULE_REQUESTED` |
| New time requested, note only | `yarn try:status RESCHEDULE_REQUESTED --note-only` |
| The new-time form, awaiting | `yarn try:status AWAITING_BUYER --future`, reload, tap "I need a new time" |
| The new-time form, confirmed (button under the directions) | `yarn try:status CONFIRMED --future`, reload, scroll to "I need a new time" and tap it |
| Errors in the form | tap "Send request" with nothing chosen, or type more than 200 characters in the message |
| A real request (the pass turns to "New time requested") | choose a time, send. After a reload the pass still shows the request |
| "Network is poor" (nothing sent) | fill the form, switch on flight mode (or DevTools, Network, Offline), send. Switch it off and send again: it saves |
| "This pass changed" | open the customer link in two tabs, confirm in one (or send a request), then send in the other |
| What the rider and the vendor see | after a real request on a confirmed pass, open the rider link (red "DO NOT GO", no message) and the vendor link ("Time they asked for") |
| Delivered | `yarn try:status DELIVERED` |
| Cancelled | `yarn try:status CANCELLED` |
| That time has passed (awaiting or confirmed) | `yarn try:status AWAITING_BUYER --passed`, or `CONFIRMED --passed` |
| Back to a window in the future | `yarn try:status AWAITING_BUYER --future` |
| Today, tomorrow, or a later date in the heading | make passes for different days in `/new` |
| No rider | make a pass without rider details |
| Long names | make a pass with a long business name and item |
| Loading, and slow after 5 seconds | `/c/#demo-loading`, `/c/#demo-slow` |
| Offline, timeout, server down, rate limited, link not working | `/c/#demo-offline`, `demo-timeout`, `demo-server-down`, `demo-rate-limited`, `demo-unavailable` |
| Real link problems | open `/c/` with no `#…`, with `#nonsense`, with a changed character in the link, or with the vendor or rider link (printed by `yarn try:card`) |
| Offline for real | switch the phone to flight mode before opening the link |

**The rider block on `/v/#` and how to see it locally.** Start `yarn dev:api` and `yarn dev`, make a pass at `/new` (with a rider), open its vendor link (the page you land on, or `yarn try:card`), then:

| State | How |
|---|---|
| Change rider (form with the warning) | tap "Change rider" |
| Add a rider | make a pass at `/new` with no rider details, open its vendor link, tap "Add rider" |
| Errors under the boxes | tap "Replace {rider}" with empty boxes, or type `12345` as the number |
| Saved, with "Send to {rider}" | fill in a name and a number such as `08023334444`, save |
| The old rider link no longer works | before the swap copy the rider link (under "Show or copy the links"), swap, open the copied link: "This link is not working" |
| "Network is poor" (nothing changed) | fill the boxes, switch on flight mode (or DevTools, Network, Offline), save. Switch it off and save again: it saves |
| "Saving…" and a slow network | DevTools, Network, "Slow 4G" or "Slow 3G", save. After 10 seconds it says it is taking too long and keeps your details |
| "This pass changed" | open the vendor link in two tabs, swap the rider in one, then save in the other (the first one's save is refused) |
| A locked pass for a new rider | `yarn try:status CONFIRMED --attempts 5`, reload the vendor page (verdict "PIN locked"), swap the rider: the verdict becomes "Confirmed" and the new rider's page shows all 5 tries |
| No rider controls | `yarn try:status DELIVERED` or `CANCELLED`, reload |

`yarn try:status` changes the **newest** card in your local database, so make the pass you want to look at last.
| Large text | raise the browser or phone text size to 200% |
| Light and dark | switch the phone's theme |

**`/c/#` as built in T2.2.** Order: header, barrier, what is needed now, contacts. The header holds "Delivery pass", the pass number ("No. KY3F", so it is not mistaken for the PIN), the status as a big heading, and one short line. The word on every screen is "delivery pass"; "visitor's pass" is only the idea behind the design, not wording. When the customer is being asked, or has confirmed, the day and time sit large in the header ("Today, 2PM to 4PM") and are not repeated lower down. Each fact appears once.

| Pass | Heading and line under it | Below the barrier |
|---|---|---|
| Awaiting | "Can you receive your {item}?", day and time, then date (today and tomorrow only) and "From {vendor}" | Yes button, vendor, rider |
| Confirmed | "Delivery confirmed", day and time, then "Your {item}" | PIN, rider, vendor |
| New time requested | "New time requested", "Waiting for {vendor} to answer." | Time asked for (with the old time as one line under it), vendor, rider |
| Delivered | "Delivered", "Your parcel has arrived." | Vendor |
| Cancelled | "Cancelled", "{vendor} cancelled this delivery." | Vendor |
| Time over (awaiting) | "That time has passed", "Your parcel was set for {day}, {window}." and a notice to ask {vendor} for a new time | Vendor (with WhatsApp), rider |
| Time over (confirmed) | Same heading and line | PIN with a notice under it (keep it ready if the rider is still coming), rider, vendor |

A contact is the name, the number written once as selectable text, and a "Call" button (the number stays readable where `tel:` fails). The rider is labelled "your rider" and shows first name only. The PIN is shown only while the delivery is confirmed, in large display type with no Copy button, above "Give this to the rider only when you receive your parcel." It is hidden while a new time is requested, because a rider cannot deliver then. "The time is over" uses the server's time, never the phone's clock. The new-time button arrives in T4.3. The PIN and the heading shrink with the screen width, so large text does not clip them. While loading, a skeleton of the same blocks shows, with "Still loading. Your connection may be slow." after 5 seconds. A link for another role, a forged, expired or missing link, and an empty address all show the same "This link is not working" block, which never says why. Offline, timeout, server down and rate limited each have a plain message and "Try again". The page tells the Worker once that the customer opened the link, and only while the tab is visible, so a link-preview robot is not counted.
| `/r/#` | Verdict, gate code, landmark, map, call the customer or the seller, PIN entry (T3.3) | no rider details needed, no address, open street (no gate code: landmark takes the big box), wrong PIN, locked, not yet recorded |
| `/guides/what-to-send-your-rider/` | A numbered list of what to send, a message to copy, and “Before the rider leaves” (056) | default, without JavaScript |
| `/guides/stop-wasted-trips/` | Eight numbered steps, parted by dashed lines (056) | default, without JavaScript |
| `/privacy` | Plain words under seven headings, with a link home (048) | default, without JavaScript |
| 404 | Stop-colour verdict block "WRONG GATE", barrier down, plain explanation, 56px "Go to DropNod home" button. `noindex` | default |

**`/c/#` as built in T2.3.** While the pass is awaiting and its time has not passed, a tear-line block under the barrier holds one 56px button, "Yes, I can receive it" (house icon), so it is visible without scrolling. Under it is a secondary button, "I need a new time" (clock icon, added in T4.3). While sending, the label becomes "Confirming…", the button keeps its width and cannot be tapped twice. Nothing animates until the server says yes. Then the barrier lifts (600ms, `transform` only); with reduced motion it shows its final state. There is no stamp. After a reload the pass shows the barrier up at once. The PIN block takes the Yes button's place in the same update. Above "Yes" one line says "Tap Yes to get your delivery PIN." While the pass is confirmed and its time has not passed, the PIN block says "Open this link again to see your PIN." and holds a secondary button, "Tell {seller} you said yes" (052). It is optional: the pass is already confirmed. It opens the seller's chat with a short message: "Good morning.⏎⏎This is Tunde. I can receive my sneakers today, 2PM to 4PM (pass KY3F)." (the pass number tells a busy vendor which delivery it is; no link, no PIN). Failures show a plain `Notice` above the button and the button stays, because nothing was saved: offline ("Not confirmed yet. Check your internet, then tap Yes again."), too slow, too many tries, server problem, and "This pass changed. Check the new details, then tap Yes again." when the vendor changed something while the page was open (the new details are already on screen). If the pass was cancelled, delivered or its time passed in the meantime, the screen reloads and shows the real state. Once the time has passed, that button goes, the seller's contact gets a "WhatsApp" button (also for an awaiting customer), and the message asks instead of confirming: "This is Tunde. The time for my sneakers has passed (today, 2PM to 4PM, pass KY3F). Is it still coming?"

**`/c/#` as built in T4.3.** "I need a new time" is offered while the pass is awaiting or confirmed and its time has not passed. It is not offered after a request is sent, once the time has passed (the page then asks the customer to contact the vendor, as before), or when the pass is delivered or cancelled.

- **Where the button sits.** While awaiting, under "Yes", as a 56px secondary button (the one solid button on screen stays "Yes"). Once confirmed, in a tear-line block of its own **under the directions**, so the PIN and the rider's stop stay first and the button does not compete with "Save directions".
- **The form** replaces the block the button was in (the "Yes" block, or the button's block), titled "Ask for a new time": "Choose a new time, write a note, or both. {vendor} will answer." Then "Which day?" (Today, Tomorrow, Other day, with the date as on `/new`), "Which time?" (the big window buttons) and "Message for {vendor} (optional)" with the hint "Example: only after 4pm". Nothing is chosen at first. Changing the day drops the chosen time, so a time that is not shown is never sent. "Send request" is the solid button and "Go back" the secondary one. It says "Go back" and not "Cancel" because "Cancel" could be read as cancelling the delivery. The message box says "Message for", not "Note", because a confirmed pass already shows "Note for the rider" on the same screen. When the form opens, focus moves to it (it can be a long way down the page). On a confirmed pass the PIN stays on screen.
- **Errors** are shown under the part that is wrong: "Pick a new time or write a note." under the time buttons (a time or a message fixes it), a message that is too long under its box, "That time has already passed. Pick a later time." or "Pick a day within the next 14 days." under the time buttons. The first one gets focus, and an error goes away when the person changes anything. A failed send says nothing was sent, in a notice above the buttons ("Network is poor. Your request was not sent. Your details are still here. Try again."), also for a timeout, rate limiting and a server error, and keeps the chosen time and the message. While sending, the button says "Sending…", is disabled and a second tap sends nothing. "This pass changed. Check the details above, then send your request again." shows the new pass and keeps what was typed. If a request is no longer possible (the pass was delivered or cancelled, or a request is already waiting) the screen reloads and shows the real state.
- **After a request is saved** the pass shows "New time requested" with "Waiting for {vendor} to answer.", the barrier stays down, "Time you asked for" holds the time and the message, and the PIN is hidden (as built in T2.3). Focus moves to the new heading and a hidden status line says "Request sent. {vendor} will answer."
- **What the others see:** the vendor's pass shows the time and the message asked for. The rider's pass turns red with "DO NOT GO" ("{customer} asked for a new time. Wait for {vendor}.") and never shows the time or the message.

**`/c/#` as built in T2.4.** Until directions are saved, the header ends with "Next: tell the rider where to stop" (a bordered 48px button with a down arrow, smaller than a full button so the PIN stays high; not a `#` link, which would overwrite the token) that scrolls to the block. Once confirmed, and only while the time has not passed, a block after the PIN asks "Where should the rider stop?": "Nearest landmark", then "Is there a gate or security?" (folded, holds "Gate code"), "Note for the rider" (hint "Example: Leave with my neighbour"), "Add my location", the line "Your seller and rider will see these directions." with the privacy link in the same line, and "Save directions". After saving, it becomes a short summary headed "Where your rider will stop", with a visible "Saved. Your rider will see this." and "Change directions", so the contacts stay close. While changing, "Keep as it was" closes the form, and a saved box cannot be emptied ("You can change this, but not leave it empty.").

| Location | What shows |
|---|---|
| Looking | "Finding you…", button and Save off |
| Good (100 m or better) | "Location ready. Save to send it." and "Remove location" |
| Weak (over 100 m, up to 1 km) | A wait notice, "Use it anyway", "Try again" |
| Too rough (over 1 km, or no accuracy) | A wait notice and "Try again" only. It cannot be saved |
| Refused or no feature | The "GPS denied" wording in §7 |
| No position or too slow | "We could not find you. Type the landmark instead, or try again." |

A save that fails keeps everything typed and says so in a notice above the button. A box with an error gets focus and is scrolled into view. An all-empty save puts "Type a landmark or add your location first." on the landmark box; if something is already saved it says "Nothing new to save. Your directions are unchanged." instead.

**`/r/#` as built in T3.1.** Order: the verdict on a solid colour block (go, wait or stop, with "Delivery pass" and the number, the reason, then day and time with "{item} for {customer}, from {vendor}"; the day and time go when the time is over), barrier, then "Gate code" (landmark under it) or, with no gate code, "Where to stop" with the landmark in a 3px box, then the note and "Open map" (a Google Maps link, only when there is a pin), then the customer as a contact ("your customer") and the seller as a contact ("the seller", 051). Missing details are left out; with no directions at all it says "No directions yet.", and under GO also "Call {customer} to ask.", or "{seller}" when there is no customer number. Under the verdict, while there is no reply: "Call {customer} before you leave." where there is a number, otherwise "Call {seller} before you leave." Once the time has passed: "The time was {when}." Cancelled and delivered show the verdict and barrier only (delivered says "Delivery recorded."). The pass is checked again when the tab comes back into view or the phone reconnects; if that fails, an outlined notice above says it may be out of date, with "Check again".

**`/r/#` as built in T3.3.** On a **confirmed** pass, including when its time is over, a block "Customer’s PIN" holds the entry. It comes right after the directions when the verdict is GO, and after the customer's contact when the verdict says to call first. It is one large box (display font, spaced digits, 2px border) that opens the phone's number keyboard and keeps only digits, so "0042" stays "0042" and a pasted "12 a3-4" becomes "1234". Nothing is sent until "Confirm delivery" is pressed; with fewer than four digits it says "Enter all 4 digits." and focuses the box. There is no auto-submit, so a typo never costs a try.

| State | What shows |
|---|---|
| Fewer than 5 tries left | "{n} tries left." under the box, in red from 2 and fewer (the card's own number counts at the start) |
| Sending | Button "Checking…", the box keeps focus (so the phone keyboard stays up) but ignores typing, no second send |
| Wrong PIN | The box is cleared and stays focused (the button does not take focus from it); a notice says "That PIN is not correct. {n} tries left." (no second "tries left" line) |
| Last try wrong, or locked | The box is replaced by a red notice: "PIN locked. Ask {vendor} to confirm the delivery." (the seller's "Call" button is below) |
| Network failure, timeout, server error | The not-recorded notice; the digits stay in the box; the same button tries again |
| The pass changed (cancelled, new time, closed by the vendor, link gone) | The pass is asked for again, so the verdict updates |
| Delivered | The pass becomes DELIVERED and focus moves to its heading |

Success is shown only when the server answers 200 with a delivered rider card. A pass that is awaiting, has a new time requested, or is finished shows no PIN block.

**`/v/#` as built in T4.1.** The page shows a pass and sends its links again; the vendor's actions arrive in T4.2 to T4.5 (answering a new time and changing the time are T4.4). Order: the verdict on a coloured block (the words above, "Delivery pass" and the number, the reason, then "{item} for {customer}" with the day and time), the barrier, then:

- **"Time they asked for"** while a new time is requested: the day and time, the customer's note, and "It was set for {time}." (its answers are under T4.4 below);
- **The customer:** name, whether they opened their link ("{Tunde} has not opened the link." or "Opened today, 9:14AM."), the number as text, and "Call". The opened line is left out once the pass is delivered or cancelled. A link-preview robot never counts as opened;
- **The rider** with "Call", or "No rider added yet.";
- **"Where the rider stops":** landmark, gate code, note and "Open map" (only with a pin), or "{customer} has not added directions yet.";
- **"Send the links again":** "Send to customer", "Send to rider" and "Show or copy the links" (including the vendor's own private link). There is no "Save my link", since the vendor is already on it.

A delivered or cancelled pass shows only the verdict, barrier and customer contact. The time appears once in the header: in the reason line when it is over, under it otherwise (also on a locked pass whose time has passed, since its line does not give the time). The page asks for the pass again when the tab returns, with the same "may be out of date" bar and "Check again" as the rider's. `/v/` without a `#` is the logbook (T5.2, below).

**`/v/#` as built in T4.2.** The rider block of an open pass (it is not shown once the pass is delivered or cancelled):

- **With a rider:** the rider's first name, "your rider", the number, "Call", and "Change rider" (a secondary button). **Without one:** "No rider added yet." and "Add rider".
- **The form** replaces the block (a tear-line block titled "Change rider" or "Add a rider"). When there is a rider, a warning line comes first: "{Musa} loses access to this pass as soon as you save." Then "Rider's name" and "Rider's number" (as on `/new`: the number is spaced as it is typed). The boxes start empty, because a swap is a different person, and the name box has focus. The buttons are "Replace {Musa}" and "Keep {Musa}", or "Save rider" and "Cancel" when there is no rider. There is no confirm dialog: `Dialog` is for cancel and delete only, and the warning, the button naming the rider and the way back are the confirmation (DECISIONS 039).
- **Errors** are shown under the box that is wrong, the first one gets focus, and an error goes away when the person types in that box. Whatever was typed stays after a failed save. A failed save says nothing was changed, in a notice above the button: "Network is poor. The rider was not changed. Your details are still here. Try again." (also for a timeout, rate limiting and a server error). While sending, the button says "Saving…", is disabled and a second tap sends nothing.
- **"This pass changed."** When the pass changed since it was loaded (another tab or device, the version no longer matches), the new pass is shown, what was typed stays, and the warning now names the rider the pass really has: "This pass changed. Check the rider named above, then save again." If the card already holds exactly the rider that was sent (a reply was lost), it counts as saved.
- **After a save** a block of its own comes above the rider's contact: a tick, "Saved. Earlier rider links no longer work. Send {Kola} the new one.", and a solid "Send to {Kola}" WhatsApp button with the new link. It comes before "Call" because sending the link is what finishes a swap. Focus moves to that line, since the Save button has gone. It stays until the vendor opens the form again or leaves the page. "Send the links again" lower down shows the new rider too.
- **A locked pass** gets all 5 tries back for the new rider: the verdict goes from "PIN locked" to "Confirmed" (or whatever the status says).
- **If the link no longer works** (the pass was closed in the meantime) the page asks for the pass again, as on the other screens.

**`/v/#` as built in T4.4.** The vendor answers a new time, or changes the time, from the pass (DECISIONS 041, 042). The calls and what each reply means for the screen are in `lib/client/vendorAnswer.ts`.

- **Under "Time they asked for"** (the day and time, the note, "It was set for {time}."; a request that holds only a note is titled "Their request", since it asks for no time) come the answers in this order: "Approve this time" (solid), "Set another time" and "Keep the old time" (outlined), then "If you keep the old time, {Tunde} needs to say yes to it." A request that holds only a note has no time to approve, so there is no Approve and "Set another time" is the solid button. There is no confirm dialog (`Dialog` is for ending a pass: cancel, delete and closing without the PIN): the words on the buttons and the line under them say what will happen.
- **"Set another time"** opens a tear-line block of that title under the request, which stays on screen. A warning line comes first: "{Tunde} will be asked to say yes to the new time." Then the day and time picker with nothing chosen, "Set this time" and "Go back". The block takes focus when it opens. A time the server refuses (it has passed, more than 14 days ahead, the time already set, or a pass too old for it) is shown under the picker in the server's words, moves focus to the picker, keeps what was chosen, and goes away when the choice changes. Sending without a choice says "Pick a day and a time."
- **"Change time"** is one outlined button in the customer's block, after "Call" (as "Change rider" is after the rider's Call), on an open pass with no request waiting (awaiting or confirmed, including when the time has passed). It opens the same form, which comes right under the customer's block while the button is hidden. It has no time of its own on screen, since the header already says it. It is not shown while a request is waiting, because "Set another time" is.
- **While sending,** the pressed button says "Saving…", every answer is disabled, and a second tap sends nothing.
- **A failed answer** keeps the buttons (and the picked time) and says so in a notice above them: "Network is poor. Nothing was changed. Try again." (rate limiting and a server error are worded the same way; a timeout says "It may not have saved. Try again."). If the server will not approve the time they asked for (it has passed, or the pass is too old for it), its words show in that notice and "Set another time" is right under it.
- **After an answer** a block of its own comes first, above the customer's contact: a tick and one line saying what holds now ("Saved. Tunde is confirmed for tomorrow, 8AM to 10AM.", "Saved. The time stays today, 2PM to 4PM. Tunde needs to say yes to it." or "Saved. The new time is …. Tunde needs to say yes to it."), a line saying "Your rider’s link still works." (and, unless the time was approved, that they will see the pass is waiting for the customer), and a solid "Send to {Tunde}" WhatsApp button (opens the customer's number, or lets the vendor choose the contact when there is none). Focus moves to the first line, since the buttons have gone. It is not shown once the pass is delivered or cancelled. It goes away when the vendor opens a form, and when the pass is read from the server again (the tab comes back into view, the phone reconnects, or "Check again" works): the customer may have answered by then, and the block would be showing something old. The vendor's usual path, tapping "Send to {Tunde}" and coming back from WhatsApp, therefore ends with it gone. A check that fails does not remove it.
- **"This pass changed."** When the pass changed under the vendor (another tab or device) and the answer did not go through, the newer pass is shown with a notice in a block above: "This pass changed while you were looking. Check it, then try again." Nothing typed is kept. The notice goes away in the same ways as the block above. If the card already holds what was sent (a reply was lost), it counts as saved.
- **If the answer is no longer possible** (the pass was closed, or the link stopped working) the page asks for the pass again, as on the other screens.

**`/v/#` as built in T4.5.** The vendor ends a pass by hand: cancels it, closes it without the PIN, or deletes it (DECISIONS 043). The calls and what each reply means for the screen are in `lib/client/vendorClose.ts`; the dialogs are in `components/CloseBlock.tsx`.

- **"Finish without the PIN"** is a tear-line block on an open pass (awaiting, confirmed or asking for a new time), after "Send the links again". It says "Use these if the rider can’t enter the customer’s PIN." and holds two 56px buttons: "Mark as delivered" (check icon, outlined) and "Cancel delivery" (cross icon, `danger`). **When the PIN is locked** the block moves up, right under the barrier and the "tell the customer" block, above everything else, because the verdict says only the vendor can close the pass. It says "Mark it as delivered when you know it arrived, or cancel it." (the verdict above already says who used all 5 tries) and "Mark as delivered" is the solid button. It is shown once, in one place or the other.
- **"Delete this pass"** is the last block on every pass, open or finished: a line ("Removes this pass and its three links for good.", and on an open pass "To let the customer and rider see that it is off, cancel it first.") and one outlined button, "Delete pass" (bin icon). It is outlined, not solid red, because it is the rarest action and the dialog's own button carries the red. A delivered or cancelled pass shows only this block of the three.
- **Every button opens a dialog and sends nothing.** The dialog has the title as its name, a warning line (one short bold fact, never a paragraph), the consequence in plain words under it, and the buttons: the one that does it first, the safe one after it ("Keep delivery", "Go back", "Keep pass"). **Cancel:** "Cancel this delivery?", "You cannot undo this.", "{Tunde and Musa} will see that it is cancelled when they open their link. DropNod does not message them, so tell them yourself." Buttons "Yes, cancel delivery" and "Keep delivery"; focus starts on "Keep delivery". **Mark as delivered:** "Mark as delivered?", "You cannot undo this.", "The customer’s PIN will not be used. This pass will say “Delivered without PIN”.", then one box, "Why are you closing it without the PIN?", with the hint "Only you see this. {Tunde} sees Delivered.", and the buttons "Mark as delivered" and "Go back"; focus starts in the box. **Delete:** "Delete this pass?", then "You cannot undo this." (on an open pass "This pass is still open.") and "The pass and its three links are removed for good." (on an open pass followed by "{Tunde and Musa} will lose their links at once and will not be told why. To stop the delivery and let them see it, cancel it instead."). Buttons "Yes, delete pass" and "Keep pass"; focus starts on "Keep pass". The names are the customer's and, when there is one, the rider's first names.
- **A blank reason** is refused in the server's words under the box ("Say why you are closing this without the PIN."), the box gets focus, and the words go when the vendor types. The dialog stays open with what was typed.
- **While sending,** the pressed button says "Saving…" (delete: "Deleting…"), both buttons are disabled, a second press sends nothing, and Esc and a tap outside do nothing.
- **A failed send** keeps the dialog open (and what was typed), with a notice above the buttons: "Network is poor. Nothing was changed. Try again." (a timeout says "It may not have saved", and for a delete "It may not have been deleted"). The buttons work again.
- **After a cancel or a close without the PIN** the dialog goes, the verdict changes ("Cancelled", or "Delivered without PIN" with "Reason: …"), the two closing blocks go, and focus moves to the verdict heading, since the buttons that were pressed have gone. Nothing tells the customer or the rider: the dialog said so.
- **After a delete** the page shows "Pass deleted" (focus on it) and nothing else, and stays so when the tab comes back into view. The only link is "All deliveries" in the header (T5.2).
- **"This pass changed."** If the pass changed under the vendor (the customer answered, the rider closed it with the PIN) the dialog closes, the newer pass is shown with "This pass changed while you were looking. Check it, then try again." above it, and nothing was done. If the card already holds what was sent (a lost reply), it counts as saved. If doing it is no longer possible, or the link stopped working, the page asks for the pass again.

**`/v/` as built in T5.2.** The logbook (DECISIONS 045). An open pass, and every message screen under `/v/#…`, has "All deliveries" in the header; it changes only the `#`, so no page loads. A wrong link still says it is not working. A pass opens at the top; coming back shows the last list at once, at the same scroll position, and checks it again behind. Focus moves to the page on both.

| State | What shows |
|---|---|
| Loading | Three blank rows; "Still loading. Your connection may be slow." after 5s |
| Empty | "Nothing going out today.", "Only passes made in this browser show here.", "Create a pass" |
| Some or all not checked | A plain notice with the reason, "Check again", and "Couldn’t check" rows with the saved time |
| A later re-check does worse (tab return, reconnect) | The earlier list stays, under the "may be out of date" bar |
| Dead passes removed | One line saying how many were taken off the list |
| Storage blocked | A wait notice: open in Chrome or Safari, or use the saved private link |

**`/` as built in T6.1.** Phone spacing (052): the heading has a line height of 1.05, the sections are 32px apart and the steps have 20px above and below; from 768px these are tighter. For a visitor who knows nothing (046). Order on a phone: "DropNod" and "Your deliveries" (to `/v/`); the heading "Make sure your customer is in before your rider leaves"; "For people who sell online and send orders by rider. DropNod isn’t a courier: you use your own rider."; the name box and the example pass (`PassPreview`); "Make a delivery pass" (to `/new`); "Free. No sign-up. No app to install."; then "How it works", parted by dashed lines: You, "Fill in one short form. Send your customer and rider their links on WhatsApp."; Customer, "Taps Yes, says where the rider should stop, gets a 4-digit PIN."; Rider, "Sees where to go. Enters the customer’s PIN when handing over the parcel." At the foot, below a dashed line: links to the two guides, then "Privacy". From 768px the heading and the line sit on the left, the box, pass and button on the right, and "How it works" runs below both in three columns. There is no barrier: it took too much room (removed after seeing it built). The heading is 40px, and 30px on screens under 700px high (050). Without JavaScript everything shows with the sample name, and there is no box. The header wraps with large text.

**Privacy links.** On `/new`, above "Create pass": "Pass details are deleted 3 days after the delivery time.", with "Privacy (opens in a new tab)" following in the text. The same link follows "Your seller and rider will see these directions." on `/c/#`. It has padding for a finger rather than a row of its own (049). The privacy page counts in days, as `/new` does.

**An open pass (057).** The warning above shows on all three passes when a check fails or the phone goes offline. "You are offline" tries again by itself when the connection returns. When the delivery time ends on an open page, the pass changes at once and is checked again.

**Customer flow:** one tap confirms and saves at once. Then ask "Where should the rider stop?" as a second, optional save. A customer who leaves halfway has still confirmed.

## 6. Motion

| Moment | Motion | Time |
|---|---|---|
| Confirmation saved | Barrier lifts | 600ms, `cubic-bezier(.2,.8,.2,1)` |
| Landing | The name changes on the example pass, with no animation | per keystroke |
| Everything else | None | |

Animate `transform` and `opacity` only, after the server confirms. With reduced motion, show the final state immediately.

## 7. Voice

Plain English as spoken in Lagos offices and estates. Short and polite. Say what happened and what to do.

**The chosen words are settled:** the glossary and the one-fact-once rules are in DECISIONS 049. Read it before writing or changing any screen text.

| Moment | Copy |
|---|---|
| Empty logbook | "Nothing going out today." with the "Create a pass" button |
| Pass may be old | "This may be out of date. We could not check for changes. Check your internet.", with "Check again" |
| Send failed | "Not sent. Your details are still here. Try again." Offline starts "Network is poor.", a timeout starts "This is taking too long.", a server fault starts "Something went wrong on our side." |
| Empty required box | Say what to do: "Enter your business name.", "Enter the customer's name.", "Say what you are sending." Never "Required" |
| Opt-in tick (consent v2) | "DropNod may message me on WhatsApp about new features." |
| Where the rider stops | Heading "Where should the rider stop?", box "Nearest landmark" (hint "Example: Blue gate after the second speed bump"). "Save directions" |
| Weak location | "This location is rough (about 300 m). It is not added yet." |
| Location too rough | "We can only tell roughly where you are (about 50 km), so it cannot be added. Type the landmark instead." |
| GPS denied | "Location is off. Type the landmark instead. To add your location, allow it in your browser, or open this page in Chrome or Safari." Shown at once, also when the browser refuses without asking (the X app) |
| Unavailable | "This link is not working. It may have expired, or it was not copied fully. Ask the person who sent it to send it again." |
| Wrong PIN | "That PIN is not correct. 3 tries left." |
| Not recorded | "Network is poor. Not saved yet. Don’t leave until it is. Try again." (also "This is taking too long…" and "Something went wrong on our side…" with the same middle). Never says delivered, and never says it failed |
| PIN locked | "PIN locked. Ask {vendor} to confirm the delivery." |
| Delivered (rider) | Verdict "DELIVERED", line "Delivery recorded." |
| Growth prompt | "You sell too?" then the link "Make your own delivery pass, free (opens in a new tab)" |
| WhatsApp to rider | "Good afternoon Musa.⏎⏎Delivery for Tunde from Ada's Closet, today, 2PM to 4PM.⏎⏎Open this when you are on your way:⏎{link}". Without a rider name: "Good afternoon.⏎⏎Delivery for Tunde…" |
| WhatsApp to yourself | "My private DropNod link for Tunde's delivery (sneakers, today, 2PM to 4PM).⏎⏎Keep it safe:⏎{link}" |
| Dates inside a message | "today, …" and "tomorrow, …" as they are; a later day takes "on": "is sending your sneakers on Tue 22 Dec, 12PM to 2PM." |
| WhatsApp to customer | "Good afternoon Tunde.⏎⏎Ada's Closet is sending your sneakers today, 2PM to 4PM.⏎⏎Please confirm here:⏎{link}" |

Every WhatsApp message is short paragraphs: ⏎ means a line break, ⏎⏎ a blank line. The link always sits alone on the last line, after a line ending in a colon. The greeting follows the time of day in Lagos, at the moment the pass is created: "Good morning" before noon, "Good afternoon" until 5PM, "Good evening" after. The day reads "today", "tomorrow", or "Fri 18 Dec". Names are first names only. Messages go out as `https://wa.me/{number}?text=…` (digits only, text URL-encoded), or `https://wa.me/?text=…` when no number was given. Link previews: a striped barrier and fixed words, no personal details (below).

**Previews and icons (T6.3, 054).** Two pictures (1200×630, under 300 KB), each with "DropNod" and a level striped barrier inside the middle square, so a square crop keeps them. `public/og.png`, for card links, adds "Delivery pass". `public/og-site.png`, for `/`, `/new`, `/privacy` and the guides, has the barrier and a large "DropNod" only: a sentence in the picture was unreadable clutter on a phone. All words are fixed; no title repeats its picture:

| Link | Title | Line |
|---|---|---|
| Customer | Confirm your delivery | Say if you can receive it. |
| Rider | Delivery for you to drop off | See where to go. |
| Seller | Your private seller link | Keep it to yourself. |
| `/` | Make sure your customer is in before your rider leaves | For people who sell online and send orders by rider. |
| `/new`, `/privacy`, guides | the page title | the page description |

The picture and the icons keep the `Barrier` component’s proportions (post 36×96; arm 28 tall, 36 below the top of the post), so change them together. Icons: the barrier in `app/icon.svg`, `app/favicon.ico` and `app/apple-icon.png`.

## 8. Sleekness checklist

- [ ] The first screen of a customer link looks like a pass, not a form, and loads without a jump.
- [ ] The barrier lifts smoothly on a cheap Android phone.
- [ ] A rider can read the verdict and gate code at arm's length outdoors.
- [ ] The PIN pad is large, uses the number keyboard and never loses digits.
- [x] The WhatsApp message reads like a polite person wrote it.
- [ ] Offline and error screens look designed, not like browser failures.

## 9. Easy for anyone

- One main action per screen. Icons always have words beside them.
- Say "your parcel" and "the rider", never "card", "token" or "status".
- Explain the PIN where it appears: "Give this to the rider only when you receive your parcel."
- On `/new`, preselect Today, offer windows as large buttons, and fold optional fields away.
- Accept `0803...`, `+234...` and numbers with spaces.
- Layouts survive 200% text size. Button icons never shrink, and a phone number shrinks on a narrow screen rather than touch the edge (050).

## 10. Estates and open streets

Never assume there is a gate.

| | Gated estate | Open street |
|---|---|---|
| Customer is asked | Landmark, then "Is there a gate or security?" which reveals the gate code field | Landmark only; the gate question stays closed |
| Example hint | "Blue gate after the second speed bump" | "Yellow house beside the vulcaniser, after the junction" |
| Rider's big box | Gate code, landmark below | "WHERE TO STOP" with the landmark |
| Drop-off instruction | "Leave with security" | "Leave with my neighbour" |

An empty gate code never shows as a blank box or a warning.

## Verify before building
- Tailwind v4 needs fairly recent browsers (about Chrome 111, Safari 16.4). If older phones matter, use v3.4.

## Screen reader check (T7.3)

Run by hand with TalkBack (Android) or VoiceOver (iPhone), about 10 minutes. No tool can do this one. Swipe right to move to the next item and double-tap to press it.

| # | Do this | It passes if you hear |
|---|---|---|
| 1 | Open `/new` and press "Create pass" with everything empty | You land on the first empty box and hear its name and what is wrong |
| 2 | On the date and time choices | The question, the choice, and whether it is selected |
| 3 | Make a pass, open the customer link and swipe from the top | The verdict, the day and time, the item and the seller. The barrier picture is not read as a mystery item |
| 4 | Press "Yes, I can receive it" | That it is confirmed, without you searching for it. The PIN is read digit by digit or as a number you can repeat |
| 5 | On the rider link, type a wrong PIN | "That PIN is not correct" and how many tries are left |
| 6 | On the seller link, press "Cancel delivery", then "Keep delivery" | The dialog's title and warning, and you return to "Cancel delivery" |
| 7 | Press "Copy" under "Show or copy the links" | "Copied" |
| 8 | Turn on flight mode on an open pass | That you are offline |

Note anything that is silent, read twice, or makes no sense without seeing the screen.
