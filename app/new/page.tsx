import type { Metadata } from "next";
import { preview } from "@/lib/previews";
import { NewPass } from "./NewPass";

const DESCRIPTION = "Make a delivery pass in seconds. Your customer confirms, your rider knows where to go. No sign-up.";

export const metadata: Metadata = {
  title: "Create a delivery pass | DropNod",
  description: DESCRIPTION,
  alternates: { canonical: "/new/" },
  ...preview("Create a delivery pass | DropNod", DESCRIPTION),
};

export default function NewPage() {
  return (
    <>
      <noscript>
        <p className="mx-auto max-w-[440px] p-5 font-bold">This page needs JavaScript. Please turn it on, or open it in another browser.</p>
      </noscript>
      <NewPass />
    </>
  );
}
