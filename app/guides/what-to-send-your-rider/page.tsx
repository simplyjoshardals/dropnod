import type { Metadata } from "next";
import { Guide } from "@/components/Guide";
import { preview } from "@/lib/previews";

const TITLE = "What to send your dispatch rider | DropNod";
const DESCRIPTION = "A short list and a ready message to send your rider, so they can find your customer.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/guides/what-to-send-your-rider/" },
  ...preview(TITLE, DESCRIPTION),
};

const ITEMS = [
  ["Customer’s name", ""],
  ["Customer’s phone number", ""],
  ["Address", "House number, street and area."],
  ["Something easy to see nearby", "Like “blue gate beside the chemist”."],
  ["Gate code", "Only if there is a gate that needs one."],
  ["What is in the parcel", "Like “one pair of shoes”."],
  ["Day and time", "Like “Saturday, 2pm to 4pm”."],
  ["Money to collect", "Only if your customer will pay the rider. Write the full amount."],
  ["Your phone number", ""],
] as const;

const MESSAGE = `Delivery for: [customer’s name]
Phone: [customer’s number]
Address: [house number, street, area]
Look for: [something easy to see]
Gate code: [code or none]
Parcel: [what is inside]
Time: [day], [time] to [time]
Collect: [amount or nothing]
Problem? Call me: [your number]`;

export default function WhatToSendYourRider() {
  return (
    <Guide
      title="What to send your rider"
      intro="Send all of this in one message."
      offer="DropNod puts the details on one page for your rider. It is free. DropNod does not collect money for you."
    >
      <ol className="mb-6 list-decimal pl-6">
        {ITEMS.map(([name, example]) => (
          <li key={name} className="py-2">
            <strong>{name}</strong>
            {example && <span className="block text-pretty">{example}</span>}
          </li>
        ))}
      </ol>

      <section className="border-t-2 border-dashed border-ink py-5">
        <h2 className="mb-3 font-display text-lead uppercase tracking-wider">Copy this message</h2>
        <p className="mb-3 text-pretty">Change the words inside [ ] to your own.</p>
        <p className="border-2 border-ink p-4 whitespace-pre-line">{MESSAGE}</p>
      </section>

      <section className="border-t-2 border-dashed border-ink py-5">
        <h2 className="mb-3 font-display text-lead uppercase tracking-wider">Before the rider leaves</h2>
        <p className="text-pretty">Ask your customer: “Will you be there?” Wait for a “yes”.</p>
      </section>
    </Guide>
  );
}
