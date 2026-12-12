import type { Metadata } from "next";
import { Spike } from "./Spike";

export const metadata: Metadata = { title: "Spike", robots: { index: false, follow: false } };

export default function SpikePage() {
  return <Spike />;
}
