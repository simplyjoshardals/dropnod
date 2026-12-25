import type { Metadata } from "next";
import { Guide } from "@/components/Guide";
import { preview } from "@/lib/previews";

const TITLE = "How to stop failed deliveries in Lagos | DropNod";
const DESCRIPTION = "Eight easy steps to make sure your customer is there before your rider leaves.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/guides/stop-wasted-trips/" },
  ...preview(TITLE, DESCRIPTION),
};

const STEPS = [
  ["Ask about one time", "Do not say “I am sending it today.” Ask “Will you be there today from 2pm to 4pm?”"],
  ["Wait for “yes”", "No answer is not “yes”. Call them. If they still do not answer, do not send the rider."],
  ["Ask where the rider should stop", "Get something easy to see nearby. Get the gate code if there is one."],
  ["Get told about changes early", "Say to your customer “If you will be somewhere else, call me before the rider leaves.”"],
  ["Ask who else can take it", "Ask “If you go out, who can take it for you?” Get that person’s name and number."],
  ["Share the numbers", "Give the rider your customer’s number. Give your customer the rider’s number."],
  ["Ask if the money is ready", "Only if your customer pays on delivery. Ask “Will you have the money ready?” For a transfer, check your bank app. A screenshot is not money. Tell the rider to hand over only when you say so."],
  ["Ask your rider about costs", "Ask “How long will you wait?” and “If nobody is there, what will I pay?” Tell your customer before the rider leaves."],
] as const;

export default function StopWastedTrips() {
  return (
    <Guide
      title="Stop wasted trips"
      intro="A trip is wasted when your rider gets there and your customer is not there. Do these eight things first."
      offer="With DropNod, your customer taps “Yes” and says where the rider should stop. It is free."
    >
      <ol>
        {STEPS.map(([name, what], index) => (
          <li key={name} className="border-t-2 border-dashed border-ink py-5">
            <h2 className="mb-2 text-balance font-display text-lead uppercase tracking-wider">
              {index + 1}. {name}
            </h2>
            <p className="text-pretty">{what}</p>
          </li>
        ))}
      </ol>
    </Guide>
  );
}
