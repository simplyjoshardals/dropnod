import type { Metadata } from "next";
import { NewPass } from "./NewPass";

export const metadata: Metadata = {
  title: "Create a delivery pass | DropNod",
  description: "Make a delivery pass in seconds. Your customer confirms, your rider knows where to go. No sign-up.",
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
