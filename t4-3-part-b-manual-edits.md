# T4.3 Part B: manual edits for the two files the patch cannot apply to

Only needed if step 2 of the two-step apply fails. Everything else in the patch applies with step 1.

## 1. tests/worker/reschedule.test.ts (two small edits)

a) Directly under this existing line:

    const tokenOf = (link: string) => link.split("#")[1];

add:

    /** The same token with its signature changed. The FIRST character is flipped: the last one carries unused bits, so flipping it can leave the signature as it was. */
    const forged = (token: string) => {
      const [id, role, sig] = token.split(".");
      return `${id}.${role}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`;
    };

b) In the test "answers GONE to no token, a forged token, ...", replace

    customer.slice(0, -1) + (customer.endsWith("A") ? "B" : "A")

with

    forged(customer)

(Why: the old line sometimes produced a token that decodes to the same signature, so the test failed about 1 run in 16.)

## 2. docs/DECISIONS.md (three small edits)

a) Find (it is in the T2 customer-pass record):

    the new-time button arrives in T4.3.

replace with:

    the new-time button arrived in T4.3 (040).

b) In record 040, find the line that starts `**Status:** Accepted (T4.3). **Where:**` and, in the list of places, change

    `lib/client/reschedule.ts`, BACKEND_CONTRACT, DATA_MODEL §3.

to

    `lib/client/reschedule.ts`, `components/RescheduleBlock.tsx`, `components/WhenPicker.tsx`, BACKEND_CONTRACT, DATA_MODEL §3, DESIGN.md.

c) In record 040, directly above the bullet that starts `- **What each role sees:**`, add this bullet:

    - **The button and the form.** "I need a new time" is a secondary button under "Yes" while awaiting, and in its own block under the directions once confirmed (the PIN and the rider's stop come first). It is not offered after a request, once the time has passed, or when the pass is finished. The form asks for a day and a window as `/new` does (`WhenPicker`, which copies that logic: `NewPass` was not changed, and could use it later), with nothing chosen at first. The way out is "Go back", not "Cancel", which could be read as cancelling the delivery. The message box is "Message for {vendor}", not "Note": a confirmed pass already shows "Note for the rider" on the same screen, and two "Note" boxes were confusing.
