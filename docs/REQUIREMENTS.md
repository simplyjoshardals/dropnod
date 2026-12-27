# REQUIREMENTS.md: DropNod

*Drafted 9 December 2026.*

## 1. Problem statement

**Who it's for:** Lagos social-commerce vendors sending 2 to 10 deliveries a day, plus their buyers and dispatch riders.

**Problem:** Delivery details are scattered across WhatsApp chats and calls. Buyers aren't around, riders guess addresses or wait at estate gates without a code or search open streets for the right house, and vendors get blamed.

**Solution:** One card per delivery, with a separate link for each person, showing the current confirmation, location, gate instruction, rider and delivery status. No sign-up, no app.

**Success:** v1 is live, the full flow works on a real phone, and it is published. Usage is learned from anonymous daily counts (cards, buyer opens, responses, deliveries) and opt-ins, with no outreach tests required.

## 2. Existing alternatives

| Alternative | What it does | Gap this tool targets |
|---|---|---|
| WhatsApp chats and location sharing | Free and already familiar | No single current status; details get buried |
| [Pika](https://pika.ng/solutions/social-vendors) | Checkout links, rider matching, tracking links | Built around selling and dispatching through Pika |
| [VendorDesk](https://vendordesk.com.ng/) | Sales app with order and delivery tracking | A business-management app, not a card for buyer and rider |
| [Sendbox](https://brands.ng/sendbox-nigeria-review-best-delivery-platform-for-small-businesses/) | Courier aggregation and tracking | Aimed at shipping through its couriers |

This was a quick search, not a market study. Delivery tracking is not new. The case for this tool is narrower: **works with any rider, no sign-up, coordinates all three people before the rider leaves.**

**The real competitor is WhatsApp.** If using the card takes more effort than three messages, vendors will not use it.

## 3. User stories

### MUST have
**Vendor**
- Create a card: my business name (remembered on this device), buyer name, buyer phone (optional), item, date, 2-hour window, my WhatsApp number (remembered on this device).
- Copy or send ready-written messages for the buyer and rider.
- Add or swap the rider at any time. Swapping disables the old rider link.
- See the card's current status and act on a reschedule request (approve, decline, change the window, or cancel).
- See today's deliveries saved on this device.
- Send my private vendor link to myself, so I can recover the card.

**Buyer**
- Confirm availability.
- Enter a typed address/landmark and drop-off instruction, plus a gate code only if there is a gate.
- Optionally share a one-time GPS pin.
- Request a reschedule with a preferred window or note.
- Send the update to the vendor on WhatsApp with one tap.
- See the delivery PIN and the rider's name and number.

**Rider**
- See, at a glance, whether to go: confirmed, no reply, or **do not leave**.
- See the landmark, gate code, instructions and a map link; call the buyer if the vendor added a number.
- Mark delivered by entering the buyer's 4-digit PIN.

**Visitor from search**
- Find the site by searching for delivery problems, understand it quickly and create a pass.

**System**
- Delete personal data 72 hours after the delivery window ends.

### SHOULD have
- "Delivered without PIN" with a reason, shown differently from a PIN-verified delivery.
- Refresh status when the page regains focus, plus a refresh button.
- Subtle "Create your own free card" prompt on buyer pages.
- Optional, unticked consent box: "Contact me about vendor tools." (The wording on screen is settled in DECISIONS 049.)
- Basic counts without personal data: cards created, buyer responses, deliveries, prompt clicks.

### COULD have (later)
- Saved rider book, repeat-buyer details.
- Offline viewing of an already-opened rider card.
- Analytics, pay-on-delivery, photo proof, escrow, locker routing.

## 4. MVP

**The smallest version worth showing:** create a card, buyer responds, rider sees it, PIN closes it.

**In:** every MUST story, the buyer-page growth prompt and the consent box.

**Out:** accounts, automatic WhatsApp/SMS, payments, photos, live tracking, in-app maps, rider book, analytics dashboard, offline mode, native app.

**Statuses:** `AWAITING_BUYER`, `CONFIRMED`, `RESCHEDULE_REQUESTED`, `DELIVERED`, `CANCELLED`. A delivered card records whether the PIN was used.

**Rules**
- The vendor's number is **required**, because the buyer's "send update" button needs somewhere to go. Keeping it for marketing is a separate, optional consent.
- Approving a new window returns the card to `AWAITING_BUYER` or `CONFIRMED`, depending on whether the buyer chose that exact window.
- After 5 wrong PIN attempts, PIN entry locks and the vendor must resolve it.

## 5. Non-functional requirements

**Security**
- Three unguessable tokens per card (at least 128 bits), for `/v/`, `/c/` and `/r/`.
- The server decides what each role can see and do. The rider response never contains the PIN.
- Opening a link never changes data, since link-preview bots also open links.
- Rate limits on card creation, updates and PIN entry.
- `noindex`, `no-referrer`, and no third-party scripts that record URLs.

**Privacy**
- WhatsApp previews show no names, addresses, codes or phone numbers.
- Short privacy notice at the point of entry.
- Marketing consent is explicit, timestamped and withdrawable. The consented contact list is kept separately from cards and survives card deletion.

**Performance**
- Static pages with a loading skeleton and one small data request, usable on a slow mobile connection.
- Budget: main content in under 3 seconds on throttled 4G; first-load JavaScript, compressed, under 180 KB on the pages that make or show a pass and under 150 KB on every other page. `yarn size` checks it (DECISIONS 059).
- Failed submissions keep what the user typed and offer retry.

**Accessibility and sunlight use**
- Light theme first, text contrast of at least 7:1, 16px minimum, 48px tap targets.
- Status shown with words and icons, not colour alone.
- Labelled fields, works at 360px width.

**Cost**
- ₦0. When a free limit is reached, the app should fail with a clear message, never a bill.

**Hosting constraints to settle in the architecture step**
- Vercel's Hobby plan is for non-commercial use only. A lead-capturing tool built to upsell is likely commercial, so choose a host whose free tier allows it.
- Supabase pauses free projects with too little database activity over a week. A quiet beta could hit this.

## 6. Top 5 risks

| # | Risk | Early test (before or during week 1) |
|---|---|---|
| 1 | Buyers ignore the link or distrust it | Send a clickable mock card through 3 vendors to 15 real buyers; count responses |
| 2 | Riders won't open links, or lack data | Show 5 riders the mock; watch them find the gate code and enter a PIN |
| 3 | In-app browser breaks GPS or loses `localStorage` | Tested 12 Dec 2026 (docs/SPIKE_WHATSAPP.md): WhatsApp links open in the default browser and everything works. The X app browser denies GPS and iPhone's fails `tel:`, so GPS stays optional, the number is shown as text, and vendors save their private link |
| 4 | Gate access isn't a fixed code (some estates may issue expiring visitor codes or require resident approval) | Ask 5 estate residents how a rider gets in |
| 5 | Vendors find it slower than plain WhatsApp | Time 3 vendors creating a card, then ask them to use it for a full day |

**Decision:** no pre-build user tests. Risks 1, 2, 4 and 5 are accepted and watched after launch. Risk 3 is still checked on your own phone during the first build slice.

## 7. What to cut or change

Your time is open, so the real limit is **scope creep**. Aim to publish v1 within about 2 weeks.

- **Don't call the PIN "indisputable".** It shows the rider obtained the code, not that the right parcel was handed over. A buyer can read it out over the phone.
- **The PIN needs a fallback.** A buyer may never open the link or may leave the parcel with security.
- **"Live updates" should mean refresh-on-focus**, not realtime connections.
- **"Under 15 seconds" is for repeat vendors.** First-time entry of numbers will take longer.
- **`localStorage` is convenience only.** The vendor link is the real record; clearing the browser loses the list.
- **Cut from v1:** upsell features, offline mode, analytics screens.

## 8. Assumptions

- Next.js App Router, TypeScript, Tailwind, one developer.
- Prepaid orders only; Lagos; English.
- Vendors send all links from their own WhatsApp.
- Early users, if any, arrive through your X posts, search and possibly Nairaland.
