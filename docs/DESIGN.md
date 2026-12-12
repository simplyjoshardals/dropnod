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
| Type scale (px) | 16 body, 20 lead, 30 window, 40 PIN, 64 question, 72 gate code, 96 verdict |
| Display font | Big Shoulders 800 (Google renamed it from "Big Shoulders Display"): verdicts, times, codes. Never body text |
| Body font | Atkinson Hyperlegible 400 and 700 |
| Font loading | Self-hosted `.woff2` files in `app/fonts/` through `next/font/local` (latin only; other glyphs, such as some Yoruba diacritics, fall back to the system font) |
| Spacing | 4, 8, 12, 16, 20, 32, 48. Page padding 20px |
| Borders | 2px ink for controls, 3px for the gate code box, 2px dashed for tear lines |
| Elevation | None. Separate with borders and solid blocks |
| Focus | 3px outline in `--ink`, 2px offset |

**Dark mode** is a gate at night: dark ground, bright reflective status colours with dark text. The barrier stripes stay `#A30F16` and white in both modes.

## 2. Layout

- One column, 360px first, `max-width: 440px`, centred on larger screens.
- At 768px and up: the landing page puts the explanation beside the live pass. Card screens stay one column.
- Order on every card screen: verdict, barrier, what you need now, actions, the rest.
- Primary action visible without scrolling on a 360×640 screen. Use a shorter headline size under 700px height.

## 3. Signature component: `Barrier`

| State | Arm | Used for |
|---|---|---|
| `down` | Level | Awaiting, reschedule, cancelled |
| `lifting` | Rises 9° | The moment of confirmation |
| `up` | Raised 9° | Confirmed, delivered |

Decorative (`aria-hidden`). The state is always also written in words.

Implementation (`components/Barrier.tsx`): fixed 112px height so nothing shifts; ink post plus a striped arm (red `#a30f16` and white, the same in light and dark); arm pivots at its left end; `lifting` and `up` both end at -9°; 600ms ease transition, switched off under `prefers-reduced-motion`. The arm bleeds to the right screen edge.

**Phosphor in server components:** import from `@phosphor-icons/react/dist/ssr` (the main entry needs a client context). Always import the `Icon`-suffixed names (`HouseIcon`, `WarningIcon`); the plain names are deprecated. Always pass `aria-hidden`.

### Verdicts

| Card state | Customer sees | Rider sees | Colour |
|---|---|---|---|
| Awaiting | WILL YOU BE AT HOME? | NO REPLY YET: call first | wait |
| Confirmed | YOU'RE EXPECTED | GO | go |
| Reschedule requested | NEW TIME REQUESTED | DO NOT LEAVE | stop |
| Delivered | DELIVERED | DELIVERED | go |
| Cancelled | CANCELLED | DO NOT LEAVE | stop |

Vendor wording: NO REPLY, EXPECTED, WANTS A NEW TIME, DELIVERED, CANCELLED.

## 4. Component patterns

| Component | Pattern |
|---|---|
| `Button` | 56px tall, icon + verb. `primary` (solid), `secondary` (2px border), `danger` (stop colour). While sending: label changes to "Sending…", width fixed |
| `Field` | Label above, 56px input, 2px border, error below with a warning icon. Never placeholder as label |
| `PassBlock` | Paper section separated by dashed tear lines |
| `CodeBlock` | Gate code or PIN in display font with letter spacing, "Copy" button |
| `Stamp` | Rotated bordered word: CONFIRMED, DELIVERED. With or without PIN is written inside |
| `Badge` | Used only in the logbook: icon + word |
| `Dialog` | Native `<dialog>`, for cancel and delete only |
| `Notice` | Inline full-width bar for offline, conflict and errors. No floating toasts |
| `Skeleton` | A blank pass with the barrier down; no shimmer |
| `Logbook` | Ruled rows: time, customer, badge |

**Icons:** Phosphor, `bold` for actions, `fill` for status.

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

All card screens (`/v/#`, `/c/#`, `/r/#`) share: loading (blank pass), slow after 5s, offline (marked "may be out of date", actions disabled), unavailable, conflict, rate limited, server down, window passed.

| Screen | Content | Its own states |
|---|---|---|
| `/` | A pass that prints the customer name as you type, then "Make this pass" | default |
| `/new` | "Fill the visitor's pass": your business name, your number, customer, number (optional), item, day, window, rider (optional) | empty, field errors, sending, share panel, storage blocked |
| `/v/` | Gate logbook of today and upcoming | empty, partial, storage blocked |
| `/v/#` | Pass, customer opened or not, rider add/swap, reschedule actions, share, opt-in | 5 statuses, PIN locked, delivered with or without PIN |
| `/c/#` | Question, window, vendor, rider, two buttons, then location details, PIN, "Tell your vendor" | one-tap confirmed, details saved, locating, GPS denied, weak GPS, new time form |
| `/r/#` | Verdict, gate code, landmark, map, call, PIN entry | no rider details needed, no address, open street (no gate code: landmark takes the big box), wrong PIN, locked, not yet recorded |
| `/privacy` | Plain text | default |
| 404 | Stop-colour verdict block "WRONG GATE", barrier down, plain explanation, 56px "Go to DropNod home" button. `noindex` | default |

**Customer flow:** one tap confirms and saves at once. Then ask "Where should the rider stop?" as a second, optional save. A customer who leaves halfway has still confirmed.

## 6. Motion

| Moment | Motion | Time |
|---|---|---|
| Confirmation saved | CONFIRMED stamp lands, then barrier lifts | 250ms, then 600ms, `cubic-bezier(.2,.8,.2,1)` |
| Delivered | DELIVERED stamp lands | 250ms |
| Landing | Name prints onto the pass | per keystroke |
| Everything else | None | |

Animate `transform` and `opacity` only, after the server confirms. With reduced motion, show the final state immediately.

## 7. Voice

Plain English as spoken in Lagos offices and estates. Short and polite. Say what happened and what to do.

| Moment | Copy |
|---|---|
| Empty logbook | "Nothing going out today. Create a pass." |
| Offline | "Network is poor. This may be out of date." |
| Send failed | "Not sent. Your details are still here. Try again." |
| Landmark field | "Where should the rider stop?" Hint: "Blue gate after the second speed bump" |
| GPS denied | "No problem. Type the landmark instead." Shown at once, also when the browser refuses without asking (the X app). Add "Or open this page in your browser" |
| Unavailable | "This pass is no longer valid. Ask your vendor for a new one." |
| Wrong PIN | "That PIN is not correct. 3 tries left." |
| Not recorded | "Not yet recorded. Stay here until it is." |
| Growth prompt | "You sell too? Make your own delivery pass, free." |
| WhatsApp to customer | "Good afternoon Tunde. Ada's Closet is sending your sneakers today, 2PM to 4PM. Please confirm here: {link}" |

The greeting follows the time of day. Link preview: striped barrier, "Your delivery pass", no personal details.

## 8. Sleekness checklist

- [ ] The first screen of a customer link looks like a pass, not a form, and loads without a jump.
- [ ] The barrier lifts smoothly on a cheap Android phone.
- [ ] A rider can read the verdict and gate code at arm's length outdoors.
- [ ] The PIN pad is large, uses the number keyboard and never loses digits.
- [ ] The WhatsApp message reads like a polite person wrote it.
- [ ] Offline and error screens look designed, not like browser failures.

## 9. Easy for anyone

- One main action per screen. Icons always have words beside them.
- Say "your parcel" and "the rider", never "card", "token" or "status".
- Explain the PIN where it appears: "Give this to the rider only when you receive your parcel."
- On `/new`, preselect Today, offer windows as large buttons, and fold optional fields away.
- Accept `0803...`, `+234...` and numbers with spaces.
- Layouts survive 200% text size.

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
