# Design Directions: Delivery Coordination Card

*An early exploration. The wording quoted here is out of date: DESIGN.md and DECISIONS 049 hold.*

*Prompt 4, steps 1 and 2. NEW PROJECT mode. Drafted 9 December 2026.*

## 1. Screens and states

| Route | Screen |
|---|---|
| `/` | Landing (also the SEO page) |
| `/new` | Create a card |
| `/v/` (no token) | Today's deliveries on this device |
| `/v/#token` | Vendor card |
| `/c/#token` | Buyer card |
| `/r/#token` | Rider card |
| `/privacy` | Privacy notice |
| 404 | Unknown address |

`/` and `/privacy` are static: they need only default and offline-on-navigation behaviour.

### Shared by `/v/`, `/c/`, `/r/` card screens

| State | What the user sees |
|---|---|
| Loading | Skeleton in the final layout, so nothing jumps |
| Slow (over 5s) | "Network is slow" with retry |
| Offline | Last loaded details marked "may be out of date"; actions disabled |
| Server down or daily limit reached | "Can't load right now", with a call or WhatsApp fallback if already loaded |
| Unavailable | One screen for expired, deleted, bad or replaced links |
| Conflict | "This card changed", then the fresh version |
| Rate limited | "Too many tries. Wait a minute." |
| Window passed, still open | "Window has passed" notice |

### Per screen

| Screen | Empty | Error | Success | Partial | Permission denied | Product states |
|---|---|---|---|---|---|---|
| `/new` | Blank form; saved vendor number filled in | Field errors; failed send keeps input | Share panel: buyer, rider, save my link | No rider or buyer phone yet | Storage or clipboard blocked: show link to copy by hand | Submitting; duplicate retry returns same card |
| `/v/` list | "No deliveries on this device" | One card fails without breaking the list | n/a | Some cards loaded, some unavailable | Storage blocked | Sorted: reschedules first |
| `/v/#token` | No rider: "Add rider" | Action failed, retry | Action confirmed | No buyer response yet | n/a | All 5 statuses; PIN locked; delivered with or without PIN; confirm before cancel |
| `/c/#token` | No location details yet | Field errors | "Saved. Now tell your vendor" | Confirmed without pin or gate code | GPS denied: "Type your landmark instead" | Awaiting, confirmed, reschedule pending, delivered, cancelled; locating; weak GPS accuracy |
| `/r/#token` | No address yet: call the buyer if a number exists | Wrong PIN, tries left | Delivered | Landmark but no pin, or the reverse | n/a | GO, NO REPLY, DO NOT LEAVE, DELIVERED, CANCELLED, PIN locked, not yet recorded |

## 2. Three directions

All three come from things people in Lagos already recognise. Copy is standard English, icons are [Phosphor](https://phosphoricons.com) (bold and fill), and the pictures are in `design-directions.png`. The text and background pairs checked all measure at least 7.6:1.

| | 1. Gate Pass | 2. Parcel Tape | 3. Painted Notice |
|---|---|---|---|
| Comes from | The estate gate and its barrier | A parcel in black nylon, labelled with tape and marker | Hand-painted notices on compound walls |
| Personality | Security desk: clear and official | Personal, packed by a real vendor | Loud, public, hard to miss |
| Light colours | `#F2F1EC` `#121212` `#0A5A33` `#A30F16` | `#141414` `#F1E3B8` `#FFFFFF` | `#EEE9DC` `#10234F` `#8F1414` |
| Dark mode | Night gate: dark ground, reflective stripes | Same; it is already dark | Navy wall, cream paint |
| Type | Big Shoulders + Atkinson Hyperlegible | Permanent Marker + Atkinson Hyperlegible | Alfa Slab One + Archivo |
| Density | Low | Low to medium | Low |
| Signature moment | The barrier lifts when the customer confirms | A new tape strip is stuck on at each step | The notice is repainted when the time changes |
| Weakness | Barrier graphic takes vertical space | Marker type is harder to read in sunlight | Can read as a warning or a scolding |

**My pick: 1, Gate Pass.** It is built on the problem itself, the rider stuck at the gate. The barrier shows status without reading (down: wait; up: go), and the gate code gets the biggest space on the rider's screen. It still works for open streets, where the code block is simply hidden.

## 3. Removing the generic parts (Gate Pass)

| Generic default | Replacement |
|---|---|
| "Delivery Coordination Card" | **DropNod** as the product name (confirm domain and handle) |
| Hero, three feature cards, button | Landing page *is* a working pass: type a customer name and watch it print |
| "Create delivery" form | Filling in a visitor's pass, one line at a time |
| Status badges | Barrier position plus one big word: WAIT, GO, DO NOT LEAVE, DELIVERED |
| Spinner or grey skeleton | Blank pass with the barrier down |
| Success toast, confetti | A "CONFIRMED" stamp, then the barrier lifts |
| "No data yet" | "Nothing going out today. Create a pass." |
| "Something went wrong" | "Network is poor. Your details are still here. Try again." |
| "Enter your address" | "Where should the rider stop?" Example: "Blue gate after the second speed bump" |
| "Invalid link" | "This pass is no longer valid. Ask your vendor for a new one." |
| "Powered by" footer | "You sell too? Make your own delivery pass, free." |
| Default WhatsApp message | "Good afternoon Tunde, your sneakers go out today, 2PM to 4PM. Please confirm here:" |
| Default link preview and favicon | A striped barrier, no personal details; wording as in DESIGN (DECISIONS 054) |
| "Today's Deliveries" list | A gate logbook: time, name, barrier state |

**Rules:** no gradients, glass effects, stock illustrations, emoji icons or untouched component-library styling. No Pidgin spellings.

**Icons:** `yarn add @phosphor-icons/react`, importing only the icons used.

**Choose 1, 2 or 3.** `DESIGN.md`, the backend contract, frontend architecture and UI slices come after.
